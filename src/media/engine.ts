import { create } from 'zustand'
import {
  clamp,
  fileKey,
  uuid,
  type AudioFile,
  type Episode,
  type Queue,
  type Listening,
  type Progress,
} from '@/core/model'
import { recordInterval } from '@/core/stats'
import { shuffle, errorMessage } from '@/core/format'
import {
  data,
  useData,
  queue,
  settings,
  localDB,
  put,
  setQueue,
  devicePrefs,
  notify,
  download,
  syncNow,
  mutate,
  flushLocal,
  warn,
} from '@/data/store'
import {
  done,
  selectEpisode,
  previousQueue,
  startFrom,
  reachedEnd,
  sanitizeQueue,
} from '@/data/conflict'
import { mediaURL, prefetch } from './bridge'
import { TransportError } from './cloud'
import { mayPrefetch } from './cache'
import type { Update } from '@/data/sync'

export type Status =
  | 'idle'
  | 'loading'
  | 'buffering'
  | 'playing'
  | 'paused'
  | 'seeking'
  | 'completed'
  | 'offline'
  | 'expired'
  | 'unavailable'
  | 'error'
export type Playback = {
  id?: string
  status: Status
  playing: boolean
  position: number
  duration: number
  speed: number
  volume: number
  muted: boolean
  sleep?: number | 'end'
  error?: string
}
const initial: Playback = {
  status: 'idle',
  playing: false,
  position: 0,
  duration: 0,
  speed: 1,
  volume: 0.65,
  muted: false,
}
export const usePlayback = create<Playback>(() => initial)
export const playback = usePlayback.getState
const patch = usePlayback.setState
export const failureState = (status: number, online: boolean): Status =>
  status === 401 ? 'expired' : status === 404 ? 'unavailable' : !online ? 'offline' : 'error'
export function mediaDuration(file: AudioFile | undefined, seconds: number) {
  const samples = file?.adtsSamples
  if (samples && file.sampleRate) return Math.round((samples / file.sampleRate) * 1000)
  return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 1000) : 0
}
export function listened(lastPosition: number, nextPosition: number, elapsed: number, rate: number) {
  const delta = nextPosition - lastPosition
  if (delta <= 0 || elapsed <= 0 || delta > elapsed * rate + 800) return { consumed: 0, elapsed: 0 }
  return { consumed: delta, elapsed: Math.min(elapsed, delta / rate) }
}
export class AudioEngine {
  private audio?: HTMLAudioElement
  private channel?: BroadcastChannel
  private session?: Listening
  private generation = 0
  private sequence = 0
  private source = ''
  private lastPosition = 0
  private lastWall = 0
  private lastSave = 0
  private pendingSeek?: number
  private timer?: ReturnType<typeof setInterval>
  private abort?: AbortController
  private unsub?: () => void
  private retry?: ReturnType<typeof setTimeout>
  private attempts = 0
  private wants = false
  private prefetched = false
  private dirty = false
  private errorStatus = 0
  private handoff = false
  private audioId = ''
  init() {
    if (this.audio) return
    this.audioId = uuid()
    const audio = (this.audio = new Audio())
    const ac = (this.abort = new AbortController())
    const { signal } = ac
    audio.preload = 'metadata'
    audio.volume = clamp(data().device.volume, 0, 1)
    patch({ ...initial, volume: audio.volume })
    this.restore()
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('mc-player-' + localDB().owner)
      const channel = this.channel
      this.channel.onmessage = async (e) => {
        if (e.data?.type === 'pause-for-exit' && (this.wants || this.session)) {
          const request = e.data.request
          channel.postMessage({ type: 'saving', request })
          this.pause()
          await flushLocal()
          if (!signal.aborted) channel.postMessage({ type: 'saved', request })
          return
        }
        if (typeof e.data === 'string' && e.data !== this.audioId && this.wants) {
          this.passControl('A reprodução passou para outra aba.')
        }
      }
    }
    const on = (name: string, fn: () => void) => audio.addEventListener(name, fn, { signal })
    on('loadedmetadata', () => {
      if (!this.source) return
      const ep = this.current()
      const duration = mediaDuration(ep?.file, audio.duration)
      if (duration) patch({ duration })
      if (ep && duration > 0 && Math.abs(duration - ep.duration) > 1000)
        void put('episodes', { ...ep, duration }).catch(warn)
      if (this.pendingSeek !== undefined) {
        const next = duration ? clamp(this.pendingSeek, 0, duration - 1) : this.pendingSeek
        this.positionAudio(next)
      }
      audio.playbackRate = playback().speed
      this.resetClock()
    })
    on('durationchange', () => {
      if (!this.source || !audio.readyState || !Number.isFinite(audio.duration)) return
      // A decoder can raise the end of the seekable timeline as it reads ADTS frames.
      const file = this.current()?.file
      if (file?.mime !== 'audio/aac') return
      const end = Math.round(audio.duration * 1000)
      if (!file.adtsSamples && end > playback().duration + 250) patch({ duration: end })
      if (this.pendingSeek !== undefined && this.pendingSeek <= end) this.positionAudio(this.pendingSeek)
    })
    on('playing', () => {
      this.wants = true
      this.resetClock()
      patch({ status: 'playing', playing: true, error: undefined })
      this.mediaPosition()
      this.channel?.postMessage(this.audioId)
      if (!this.prefetched) {
        this.prefetched = true
        this.preload()
      }
    })
    on('play', () => {
      this.wants = true
      patch({ playing: true })
    })
    on('waiting', () => {
      this.tick()
      this.lastWall = 0
      if (!audio.paused) patch({ status: 'buffering' })
    })
    on('seeking', () => {
      this.lastWall = 0
      patch({ status: 'seeking' })
    })
    on('seeked', () => {
      if (this.pendingSeek !== undefined) return
      this.resetClock()
      patch({
        status: audio.paused ? 'paused' : 'playing',
        position: Math.round(audio.currentTime * 1000),
      })
      this.mediaPosition()
    })
    on('timeupdate', () => this.tick())
    on('pause', () => {
      if (
        !audio.paused ||
        audio.ended ||
        audio.error ||
        !this.source ||
        playback().status === 'completed' ||
        !playback().playing
      )
        return
      this.stopSession()
    })
    on('ended', () => this.end())
    on('error', () => {
      if (this.source && audio.error?.code !== 1) this.mediaFailure()
    })
    navigator.serviceWorker?.addEventListener(
      'message',
      (e) => {
        if (e.data?.type === 'audio-error' && e.data.id === playback().id) {
          this.errorStatus = e.data.status
          if (this.wants) this.failure(e.data.status)
        }
      },
      { signal },
    )
    window.addEventListener('pagehide', () => this.flush(), { signal })
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.flush()
        else {
          this.checkTimer()
          void syncNow()
        }
      },
      { signal },
    )
    this.timer = setInterval(() => this.checkTimer(), 1000)
    this.unsub = useData.subscribe((s, was) => {
      if (!s.account) return
      if (s.online && !was.online && this.wants && playback().error) void this.resume()
      if (s.lib.episodes !== was.lib.episodes || s.lib.podcasts !== was.lib.podcasts) {
        const current = this.current()
        if (
          current &&
          (current !== was.lib.episodes[current.id] ||
            s.lib.podcasts[current.podcastId] !== was.lib.podcasts[current.podcastId])
        )
          this.metadata(current)
      }
      if (s.lib.settings !== was.lib.settings || s.lib.podcasts !== was.lib.podcasts) {
        if (settings(s).history !== settings(was).history && this.session) {
          this.newSession(this.session.episodeId, playback().position)
          this.resetClock()
        }
        const show = this.current()?.podcastId ?? ''
        const preferred = s.lib.podcasts[show]?.speed ?? settings(s).speed
        if (preferred !== playback().speed) {
          this.tick()
          patch({ speed: preferred })
          audio.playbackRate = preferred
          this.resetClock()
          this.mediaPosition()
        }
      }
      if (
        s.lib.queue !== was.lib.queue ||
        s.lib.progress !== was.lib.progress ||
        s.lib.episodes !== was.lib.episodes
      ) {
        const local = this.session
        if (local && this.wants) {
          const received = s.lib.progress[local.episodeId]
          if (
            received &&
            received !== was.lib.progress[local.episodeId] &&
            received.session !== local.id &&
            received.started > local.started
          ) {
            this.passControl('A reprodução passou para outra sessão.')
            return
          }
        }
        if (!this.wants && !this.session) this.restore()
        else if (this.current() === undefined && playback().id) this.clear()
      }
    })
    this.mediaControls()
  }
  private passControl(message: string) {
    this.handoff = true
    try {
      this.pause()
    } finally {
      this.handoff = false
    }
    this.restore()
    notify(message)
  }
  private restore() {
    const state = data()
    const q = queue(state)
    const id = q.current
    const ep = id ? state.lib.episodes[id] : undefined
    if (!ep) {
      if (playback().id) this.clear()
      return
    }
    const p = state.lib.progress[ep.id]
    const speed = state.lib.podcasts[ep.podcastId]?.speed ?? settings().speed
    if (this.source && this.source !== fileKey(ep.file)) this.unload()
    patch({
      id: ep.id,
      status: reachedEnd(p) ? 'completed' : 'paused',
      position: p?.position ?? 0,
      duration: p?.duration || ep.duration,
      speed,
      playing: false,
      error: undefined,
    })
    this.metadata(ep)
  }
  private unload() {
    this.source = ''
    this.pendingSeek = undefined
    if (this.audio?.getAttribute('src')) {
      this.audio.removeAttribute('src')
      this.audio.load()
    }
  }
  private clear() {
    this.generation++
    this.wants = false
    this.session = undefined
    this.unload()
    patch({
      ...initial,
      volume: data().device.volume,
      id: undefined,
      error: undefined,
      sleep: undefined,
    })
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = null
  }
  current() {
    return data().lib.episodes[playback().id ?? '']
  }
  private metadata(ep: Episode) {
    const podcast = data().lib.podcasts[ep.podcastId]
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return
    const art = ep.artwork || podcast?.artwork || '/brand/icon-512.png'
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: ep.title,
        artist: podcast?.name ?? 'MyCasts',
        album: 'MyCasts',
        artwork: [{ src: new URL(art, location.origin).href }],
      })
    } catch {}
  }
  private mediaControls() {
    if (!('mediaSession' in navigator)) return
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => this.resume(),
      pause: () => this.pause(),
      stop: () => this.pause(),
      nexttrack: () => this.next(),
      previoustrack: () => this.previous(),
      seekto: (e) => {
        if (e.seekTime !== undefined) this.seek(e.seekTime * 1000)
      },
      seekbackward: (e) => this.skip(-(e.seekOffset ?? settings().back)),
      seekforward: (e) => this.skip(e.seekOffset ?? settings().forward),
    }
    for (const [key, fn] of Object.entries(handlers))
      try {
        navigator.mediaSession.setActionHandler(key as MediaSessionAction, fn)
      } catch {}
  }
  private mediaPosition() {
    const { duration, position, playing, speed } = playback()
    if (!('mediaSession' in navigator) || !duration) return
    try {
      navigator.mediaSession.playbackState = playing ? 'playing' : 'paused'
      navigator.mediaSession.setPositionState?.({
        duration: duration / 1000,
        position: clamp(position, 0, duration) / 1000,
        playbackRate: speed,
      })
    } catch {}
  }
  private preload() {
    const { device, online, lib } = data()
    const next = lib.episodes[queue().items[0]]
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } })
      .connection
    if (!online || !mayPrefetch(device.saveData, connection)) return
    const ep = this.current()
    if (ep && device.preloadCurrent && device.cacheMB && ep.duration > 0)
      void prefetch(localDB(), ep, Math.min(ep.duration - 1, playback().position + 80000)).catch(
        () => {},
      )
    if (!next) return
    if (device.autoDownload) void download([next]).catch(warn)
    else if (device.preload && device.cacheMB) void prefetch(localDB(), next).catch(() => {})
  }
  private newSession(id: string, position: number) {
    const session = uuid(),
      now = Date.now()
    this.sequence = 0
    this.session = {
      id: session,
      episodeId: id,
      from: position,
      bins: [],
      session,
      started: now,
      ended: now,
      consumed: 0,
      elapsed: 0,
      position,
    }
    this.lastSave = now
    this.dirty = true
  }
  async play(
    id: string,
    options: { at?: number; tail?: string[]; queue?: Queue; retry?: boolean } = {},
  ) {
    const { lib } = data(),
      ep = lib.episodes[id],
      audio = this.audio
    if (!ep || !audio) return
    const same = playback().id === id
    if (
      same &&
      this.wants &&
      !options.retry &&
      !playback().error &&
      options.at === undefined &&
      !options.tail
    ) {
      if (audio.paused) await this.start(this.generation)
      return
    }
    const old = playback()
    if (this.session && !options.retry) this.pause()
    const generation = ++this.generation
    clearTimeout(this.retry)
    const rewind = same && old.status === 'paused' && this.source ? 0 : settings().rewind
    const at = options.at ?? (options.retry ? old.position : startFrom(data().lib.progress[id], rewind))
    const newSource = fileKey(ep.file)
    const reload = newSource !== this.source || !!audio.error || !!options.retry || !!old.error
    const speed = options.retry ? old.speed : (lib.podcasts[ep.podcastId]?.speed ?? settings().speed)
    if (!options.retry) this.attempts = 0
    this.prefetched = false
    this.errorStatus = 0
    this.wants = true
    if (!options.retry || !this.session) this.newSession(id, at)
    patch({
      id,
      speed,
      position: at,
      duration: ep.duration,
      status: 'loading',
      playing: true,
      error: undefined,
    })
    const q = queue(),
      newQ = options.queue ?? selectEpisode(q, id, options.tail)
    if (newQ !== q) void setQueue(newQ).catch(warn)
    this.metadata(ep)
    try {
      if (reload) {
        this.unload()
        this.pendingSeek = at
        const src = await mediaURL(localDB(), ep)
        if (generation !== this.generation || !this.wants) return
        this.source = newSource
        audio.src = src
        void localDB().meta.put({ id: 'playing', value: newSource })
      } else {
        this.pendingSeek = undefined
        if (Math.abs(audio.currentTime * 1000 - at) > 125) this.positionAudio(at)
      }
      audio.playbackRate = speed
      this.resetClock()
      if (!options.retry)
        this.save(options.at === 0 ? 'restart' : options.at !== undefined ? 'seek' : 'play')
      await this.start(generation)
    } catch (e) {
      if (generation !== this.generation) return
      this.failure(e instanceof TransportError ? e.status : 503, errorMessage(e))
    }
  }
  private async start(generation: number) {
    try {
      await this.audio!.play()
    } catch (e) {
      if (generation !== this.generation || !this.wants || playback().error) return
      if (e instanceof DOMException && e.name === 'NotAllowedError') {
        this.pause()
        notify('Toque em reproduzir para iniciar o áudio.')
        return
      }
      this.mediaFailure(e instanceof DOMException && e.name === 'NotSupportedError')
    }
  }
  private mediaFailure(unsupported = false) {
    const code = this.audio?.error?.code
    this.failure(this.errorStatus || (unsupported || code === 3 || code === 4 ? 415 : 503))
  }
  private failure(status: number, message?: string) {
    if (!this.wants || playback().error) return
    const online = navigator.onLine
    const state = failureState(status, online)
    patch({
      playing: false,
      status: state,
      error:
        message ??
        (online
          ? new TransportError(status).message
          : 'Trecho indisponível offline. Conecte-se ou escolha um download.'),
    })
    this.lastWall = 0
    this.save('pause')
    if (online && [429, 503].includes(status) && this.attempts < 2) {
      const gen = this.generation
      this.retry = setTimeout(
        () => {
          if (this.wants && this.generation === gen) void this.resume()
        },
        1500 * 2 ** this.attempts++,
      )
    }
  }
  resume() {
    const id = playback().id || queue().items[0]
    if (id) return this.play(id, { retry: !!playback().error })
  }
  toggle() {
    if (playback().playing) this.pause()
    else void this.resume()
  }
  private resetClock() {
    this.lastPosition = Math.round((this.audio?.currentTime || 0) * 1000)
    this.lastWall = performance.now()
  }
  private tick() {
    const audio = this.audio,
      s = this.session
    if (
      !s ||
      !audio ||
      audio.seeking ||
      this.pendingSeek !== undefined ||
      !this.wants ||
      playback().error
    )
      return
    const pos = Math.round(audio.currentTime * 1000),
      wall = performance.now()
    if (this.lastWall) {
      const delta = listened(this.lastPosition, pos, wall - this.lastWall, audio.playbackRate)
      if (settings().history && delta.elapsed > 0)
        recordInterval(s, Date.now(), delta.elapsed, delta.consumed)
      if (delta.consumed > 0) this.dirty = true
    }
    this.lastPosition = pos
    this.lastWall = wall
    if (playback().position !== pos) patch({ position: pos })
    if (Date.now() - this.lastSave >= 4900 && this.dirty) this.save('tick')
    this.checkTimer()
  }
  private save(action: Progress['action']) {
    const s = this.session,
      p = playback()
    if (!s || s.episodeId !== p.id || !data().account) return
    const now = Date.now()
    s.ended = now
    s.position = p.position
    const items: Update[] = []
    if (!this.handoff) {
      const progress: Progress = {
        id: s.episodeId,
        position: p.position,
        duration: p.duration,
        speed: p.speed,
        session: s.id,
        started: s.started,
        at: now,
        action,
        sequence: ++this.sequence,
        completed: action === 'finish' || done(p.position, p.duration, settings().finish),
      }
      items.push({ kind: 'progress', data: progress })
    }
    if (settings().history && s.elapsed > 0)
      items.push({
        kind: 'sessions',
        data: {
          ...s,
          completed: action === 'finish' || done(p.position, p.duration, settings().finish),
          bins: s.bins?.map((b) => ({
            at: b.at,
            elapsed: Math.round(b.elapsed),
            consumed: Math.round(b.consumed),
            saved: Math.round(b.saved),
          })),
          elapsed: Math.round(s.elapsed),
          consumed: Math.round(s.consumed),
        },
      })
    void mutate(items, action !== 'tick').catch(warn)
    this.lastSave = now
    this.dirty = false
  }
  flush() {
    if (this.wants && this.dirty) this.save('pause')
    void syncNow()
  }
  private stopSession() {
    this.tick()
    this.wants = false
    this.generation++
    clearTimeout(this.retry)
    this.save('pause')
    this.session = undefined
    patch({ status: 'paused', playing: false, error: undefined })
    this.mediaPosition()
  }
  async pauseForExit() {
    this.pause()
    const channel = this.channel
    if (!channel) return
    // Another tab can own the audio. Give that tab time to persist its last tick before sync.
    const request = uuid()
    await new Promise<void>((resolve) => {
      const ac = new AbortController()
      let pending = 0
      const finish = () => {
        ac.abort()
        clearTimeout(timer)
        resolve()
      }
      let timer = setTimeout(finish, 350)
      channel.addEventListener(
        'message',
        (event) => {
          if (event.data?.request !== request) return
          if (event.data.type === 'saving') {
            pending++
            clearTimeout(timer)
            timer = setTimeout(finish, 4000)
          } else if (event.data.type === 'saved' && --pending <= 0) finish()
        },
        { signal: ac.signal },
      )
      channel.postMessage({ type: 'pause-for-exit', request })
    })
  }
  pause() {
    if (this.session || this.wants) this.stopSession()
    this.audio?.pause()
  }
  private positionAudio(at: number) {
    const audio = this.audio
    if (!audio || !this.source || !audio.readyState) {
      this.pendingSeek = at
      return
    }
    const file = this.current()?.file
    const clamped =
      file?.mime === 'audio/aac' && file.adtsSamples && at > Math.round(audio.duration * 1000)
    this.pendingSeek = clamped ? at : undefined
    audio.currentTime = at / 1000
  }
  seek(ms: number, restart = false) {
    const p = playback()
    if (!p.id) return
    const at = Math.round(clamp(ms, 0, p.duration || Number.MAX_SAFE_INTEGER))
    const wasPlaying = this.wants
    if (!this.session) this.newSession(p.id, at)
    this.lastWall = 0
    patch({ position: at, status: wasPlaying ? 'seeking' : 'paused' })
    this.positionAudio(at)
    this.save(restart ? 'restart' : 'seek')
    if (!wasPlaying) this.session = undefined
    this.mediaPosition()
  }
  skip(seconds: number) {
    this.seek(playback().position + seconds * 1000)
  }
  next() {
    const q = sanitizeQueue(queue(), data().lib.episodes)
    if (q.items.length) void this.play(q.items[0], { queue: selectEpisode(q, q.items[0]) })
    else notify('Você chegou ao fim da fila.')
  }
  previous() {
    const q = previousQueue(sanitizeQueue(queue(), data().lib.episodes))
    if (q.current && q.current !== playback().id) void this.play(q.current, { queue: q, at: 0 })
    else this.seek(0, true)
  }
  private end() {
    this.tick()
    this.pendingSeek = undefined
    const ep = this.current()
    const duration =
      ep?.file.mime === 'audio/aac'
        ? mediaDuration(ep.file, this.audio?.currentTime || 0) || playback().duration
        : playback().duration
    if (ep && duration && Math.abs(duration - ep.duration) > 1000)
      void put('episodes', { ...ep, duration }).catch(warn)
    patch({ status: 'completed', playing: false, duration, position: duration })
    this.save('finish')
    this.session = undefined
    this.wants = false
    this.mediaPosition()
    if (playback().sleep === 'end') {
      patch({ sleep: undefined })
      return
    }
    if (queue().repeat && playback().id) void this.play(playback().id!, { at: 0 })
    else if (settings().autoNext && queue().items.length) this.next()
  }
  speed(speed: number) {
    speed = clamp(speed, 0.5, 3)
    this.tick()
    patch({ speed })
    if (this.audio) this.audio.playbackRate = speed
    this.resetClock()
    this.mediaPosition()
    const podcast = data().lib.podcasts[this.current()?.podcastId ?? '']
    if (podcast?.speed) void put('podcasts', { ...podcast, speed }, true).catch(warn)
    else void put('settings', { ...settings(), speed }, true).catch(warn)
    if (this.session) this.save('tick')
  }
  volume(v: number) {
    const volume = clamp(v, 0, 1)
    if (this.audio) {
      this.audio.volume = volume
      this.audio.muted = volume === 0
    }
    patch({ volume, muted: !volume })
    void devicePrefs({ volume }).catch(warn)
  }
  mute() {
    if (!this.audio) return
    if (!playback().volume) {
      this.volume(0.6)
      return
    }
    this.audio.muted = !this.audio.muted
    patch({ muted: this.audio.muted })
  }
  sleep(minutes?: number | 'end') {
    patch({ sleep: minutes === 'end' ? 'end' : minutes ? Date.now() + minutes * 60000 : undefined })
  }
  private checkTimer() {
    const { sleep } = playback()
    if (typeof sleep === 'number' && sleep <= Date.now()) {
      this.sleep()
      this.pause()
      notify('O temporizador pausou a reprodução.')
    }
  }
  playList(ids: string[], random = false) {
    const ordered = random ? shuffle(ids) : ids
    if (ordered.length) void this.play(ordered[0], { tail: ordered.slice(1) })
  }
  dispose() {
    this.pause()
    this.abort?.abort()
    this.channel?.close()
    clearInterval(this.timer)
    this.unsub?.()
    this.clear()
    this.audio = undefined
  }
}
export const player = new AudioEngine()
