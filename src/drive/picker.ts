/// <reference types="google.picker" />
import { UserError } from '@/core/format'
import { driveToken } from '@/media/cloud'
import { directory, validDriveId } from './files'
type GApi = {
  load: (
    module: string,
    handlers: { callback: () => void; onerror: () => void; timeout: number; ontimeout: () => void },
  ) => void
}
let pending: Promise<void> | undefined
export const pickerReady = () =>
  !!process.env.NEXT_PUBLIC_GOOGLE_PICKER_KEY && !!process.env.NEXT_PUBLIC_GOOGLE_APP_ID
function loadPicker() {
  if (typeof google !== 'undefined' && google.picker) return Promise.resolve()
  pending ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    const timer = setTimeout(() => fail(), 24000)
    function fail() {
      clearTimeout(timer)
      pending = undefined
      script.remove()
      reject(
        new UserError(
          'O seletor do Google não carregou. Confira sua conexão e a configuração do Picker.',
        ),
      )
    }
    function load() {
      const api = (window as Window & { gapi?: GApi }).gapi
      if (!api) {
        fail()
        return
      }
      api.load('picker', {
        callback: () => {
          clearTimeout(timer)
          resolve()
        },
        onerror: fail,
        ontimeout: fail,
        timeout: 16000,
      })
    }
    script.src = 'https://apis.google.com/js/api.js'
    script.async = true
    script.onerror = fail
    script.onload = load
    document.head.appendChild(script)
  })
  return pending
}
export async function pick(account: string, folder = false): Promise<string[]> {
  if (!pickerReady())
    throw new UserError('Configure o Google Picker e o número do projeto no ambiente do aplicativo.')
  const [, token] = await Promise.all([loadPicker(), driveToken(account)])
  const api = google.picker
  const view = new api.DocsView(folder ? api.ViewId.FOLDERS : api.ViewId.DOCS)
  view.setIncludeFolders(true).setSelectFolderEnabled(folder)
  if (folder) view.setMimeTypes(directory)
  return new Promise((resolve, reject) => {
    const builder = new api.PickerBuilder()
      .setAppId(process.env.NEXT_PUBLIC_GOOGLE_APP_ID!)
      .setDeveloperKey(process.env.NEXT_PUBLIC_GOOGLE_PICKER_KEY!)
      .setOrigin(location.origin)
      .setLocale('pt-BR')
      .setTitle(folder ? 'Escolher pasta da biblioteca' : 'Escolher arquivos de áudio')
      .setOAuthToken(token)
      .addView(view)
    if (!folder) builder.enableFeature(api.Feature.MULTISELECT_ENABLED)
    const picker = builder
      .setCallback((response) => {
        const action = response[api.Response.ACTION]
        if (action === api.Action.CANCEL) {
          picker.dispose()
          resolve([])
          return
        }
        if (action === api.Action.PICKED) {
          const ids = (response[api.Response.DOCUMENTS] || [])
            .map((doc) => doc[api.Document.ID])
            .filter((v): v is string => !!v && validDriveId(v))
          picker.dispose()
          resolve(ids)
          return
        }
        if (action === 'error') {
          picker.dispose()
          reject(
            new UserError('O Google Picker não concluiu a seleção. Confira o domínio e a chave de API.'),
          )
        }
      })
      .build()
    picker.setVisible(true)
  })
}
