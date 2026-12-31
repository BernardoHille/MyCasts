import { useState } from 'react'
import {
  Archive,
  Bookmark,
  CloudUpload,
  Database,
  Download,
  FileDown,
  FolderSync,
  HardDrive,
  Headphones,
  Info,
  LogOut,
  MonitorDown,
  RefreshCw,
  Rss,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { version } from '../../package.json'
import { DEMO, type Settings } from '@/core/model'
import { count, date, number } from '@/core/format'
import { player } from '@/media/engine'
import {
  data,
  devicePrefs,
  mutate,
  notify,
  preferences,
  settings,
  syncNow,
  useData,
  warn,
} from '@/data/store'
import { forgetBrowser } from '@/data/device'
import { backup, saveJSON } from '@/data/actions'
import { Button, Heading, Section } from './base'
import { Option, Setting, Toggle } from './preferences'
import { speedOptions } from './dialogs'
import { confirmReset, Trusted } from './storage'
import { confirmAction, go, modal, setUI, useUI } from './nav'
const seconds = [5, 10, 15, 20, 30, 45, 60, 90, 120]
const timeOptions = Object.fromEntries(seconds.map((n) => [n, n + ' s']))
const change = (v: Partial<Settings>) => void preferences(v).catch(warn)
export function Install() {
  const prompt = useUI((s) => s.install)
  const standalone =
    typeof window !== 'undefined' && window.matchMedia('(display-mode: standalone)').matches
  return (
    <Setting
      icon={MonitorDown}
      title={standalone ? 'Aplicativo instalado' : 'Instalar MyCasts'}
      sub={
        standalone
          ? 'MyCasts está aberto como aplicativo.'
          : prompt
            ? 'Adicionar à tela inicial ou à área de trabalho.'
            : 'No Chrome ou Edge, use o menu do navegador e escolha instalar. No Safari, use Compartilhar e Adicionar à Tela de Início.'
      }
      onClick={
        prompt && !standalone
          ? async () => {
              try {
                await prompt.prompt()
                setUI({ install: undefined })
              } catch {
                notify('Use a opção de instalar no menu do navegador.')
              }
            }
          : undefined
      }
    />
  )
}
function AuthSection() {
  const account = useData((s) => s.account),
    status = useData((s) => s.sync),
    pending = useData((s) => s.pending),
    sync = useData((s) => s.lastSync)
  const offline = useData((s) => s.offlineMode || !s.online)
  const labels = {
    syncing: 'Sincronizando…',
    idle: sync
      ? 'Última sincronização em ' +
        date(sync) +
        ' às ' +
        new Date(sync).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : 'Aguardando sincronização',
    failed: 'Sincronização pendente',
    expired: 'Sessão expirada',
  }
  if (!account) return null
  return (
    <>
      <div className="settingAccount">
        <span className="avatar">{DEMO ? <Headphones /> : account.name.slice(0, 1).toUpperCase()}</span>
        <span className="clip">
          <strong>{account.name}</strong>
          <small>{DEMO ? 'Acervo de exemplo · Apenas neste navegador' : account.email}</small>
        </span>
        {!DEMO && (
          <Button
            className="danger"
            onClick={() =>
              confirmAction(
                'Sair do MyCasts?',
                'Este dispositivo perderá o acesso offline. Os downloads e dados locais serão apagados se a sincronização estiver em dia. Se houver alterações pendentes, elas ficarão no perfil do navegador até você entrar de novo.',
                'Sair',
                () => forgetBrowser(true),
              )
            }
          >
            <LogOut size={16} />
            Sair
          </Button>
        )}
      </div>
      {!DEMO && (
        <Section title="Conta">
          <Setting
            icon={ShieldCheck}
            title={
              offline
                ? 'Biblioteca local'
                : status === 'expired'
                  ? 'Entre de novo para sincronizar'
                  : 'Conta do proprietário'
            }
            sub={
              offline
                ? 'Sem validação online nesta sessão.'
                : 'Apenas a conta vinculada pode acessar este acervo.'
            }
          />
          <Setting
            icon={RefreshCw}
            title={status === 'expired' ? 'Entrar novamente' : 'Sincronizar biblioteca'}
            disabled={status === 'syncing'}
            sub={
              labels[status] +
              (pending ? ' · ' + count(pending, 'alteração pendente', 'alterações pendentes') : '')
            }
            onClick={() => (status === 'expired' ? location.reload() : void syncNow())}
          />
        </Section>
      )}
    </>
  )
}
export function SettingsPage() {
  const prefs = useData(settings)
  const account = useData((s) => s.account),
    podcasts = useData((s) => s.lib.podcasts)
  const drive = useData((s) => s.device.folder)
  const favs = Object.values(podcasts).filter((s) => s.speed)
  const [expanded, toggle] = useState(false)
  return (
    <div className="preferencesBody">
      <Heading previous="home" />
      <AuthSection />
      <Section title="Biblioteca">
        <Setting
          icon={HardDrive}
          title="Google Drive"
          link="drive"
          sub={
            DEMO
              ? 'Disponível no modo privado'
              : account?.drive
                ? drive?.name || 'Conectado'
                : 'Conectar conta e escolher pasta'
          }
        />
        <Setting icon={CloudUpload} title="Importar episódios" link="import" />
        <Setting icon={Rss} title="Feeds RSS" link="rss" />
        <Setting
          icon={Archive}
          title="Preservação e backup"
          sub="Lacunas, duplicatas, exportação e restauração"
          link="preserve"
        />
        <Setting
          icon={Database}
          title="Armazenamento e dados"
          sub="Cache, downloads e uso de rede"
          link="storage"
        />
      </Section>
      <Section title="Aparência">
        <Option
          title="Tema"
          value={prefs.theme}
          options={{ system: 'Do sistema', light: 'Claro', dark: 'Escuro' }}
          onChange={(theme) => change({ theme: theme as Settings['theme'] })}
        />
        <Option
          title="Visualização da biblioteca"
          value={prefs.view}
          options={{ grid: 'Grade', list: 'Lista', table: 'Tabela compacta' }}
          onChange={(view) => change({ view: view as Settings['view'] })}
        />
      </Section>
      <Section title="Reprodução">
        <Option
          title="Velocidade padrão"
          options={speedOptions}
          value={prefs.speed.toFixed(2)}
          onChange={(value) => change({ speed: +value })}
        />
        <Option
          title="Voltar"
          options={timeOptions}
          value={String(prefs.back)}
          onChange={(v) => change({ back: +v })}
        />
        <Option
          title="Avançar"
          options={timeOptions}
          value={String(prefs.forward)}
          onChange={(v) => change({ forward: +v })}
        />
        <Toggle
          title="Reprodução automática"
          sub="Reproduz o próximo episódio da fila ao terminar."
          value={prefs.autoNext}
          onChange={(autoNext) => change({ autoNext })}
        />
        <Option
          title="Voltar ao retomar"
          sub="Ao iniciar uma nova reprodução a partir de uma posição salva."
          options={{ '0': 'Desativado', ...timeOptions }}
          value={String(prefs.rewind)}
          onChange={(v) => change({ rewind: +v })}
        />
        <Option
          title="Marcar como ouvido"
          sub="Porcentagem do episódio necessária para concluir."
          options={Object.fromEntries([80, 85, 90, 95, 98, 99, 100].map((n) => [n, n + '%']))}
          value={String(prefs.finish)}
          onChange={(v) => change({ finish: +v })}
        />
        <Setting
          icon={FolderSync}
          title="Velocidade por podcast"
          sub={
            favs.length
              ? count(favs.length, 'preferência salva', 'preferências salvas')
              : 'Edite um podcast para definir a velocidade.'
          }
          onClick={() => (favs.length ? toggle(!expanded) : go('podcasts'))}
        />
        {expanded &&
          favs.map((p) => (
            <Setting key={p.id} title={p.name} onClick={() => modal({ type: 'editPodcast', show: p })}>
              <span>{number(p.speed!, 2)}×</span>
            </Setting>
          ))}
      </Section>
      <Section title="Aplicativo">
        <Install />
        <Setting icon={ShieldCheck} title="Privacidade" link="privacy" />
        <Setting icon={Info} title="Sobre o MyCasts" link="about">
          <span>{version}</span>
        </Setting>
      </Section>
    </div>
  )
}
export function Privacy() {
  const prefs = useData(settings)
  const sessions = useData((s) => s.lib.sessions)
  const searches = useData((s) => s.device.searches)
  return (
    <div className="preferencesBody">
      <Heading previous="settings" />
      <Section title="Neste dispositivo">
        <Trusted />
        <Toggle
          title="Salvar buscas recentes"
          sub="As buscas ficam apenas neste navegador."
          value={prefs.searches}
          onChange={(v) => {
            change({ searches: v })
            if (!v) void devicePrefs({ searches: [] }).catch(warn)
          }}
        />
        <Setting
          title="Apagar buscas recentes"
          danger
          icon={Trash2}
          disabled={!searches.length}
          onClick={() =>
            confirmAction(
              'Apagar buscas recentes?',
              'A lista de buscas deste dispositivo será apagada.',
              'Apagar',
              () => {
                setUI({ query: '' })
                return devicePrefs({ searches: [] })
              },
            )
          }
        />
      </Section>
      <Section title="Histórico de escuta">
        <Toggle
          title="Registrar histórico"
          sub="Usado nas estatísticas e na retrospectiva. A posição do player é salva independentemente desta opção."
          value={prefs.history}
          onChange={(history) => change({ history })}
        />
        <Setting title="Ver histórico" icon={Bookmark} link="history">
          <span>{count(Object.keys(sessions).length, 'sessão', 'sessões')}</span>
        </Setting>
        <Setting
          title="Apagar histórico"
          disabled={!Object.keys(sessions).length}
          icon={Trash2}
          danger
          onClick={() =>
            confirmAction(
              'Apagar histórico de escuta?',
              'Isso removerá as sessões e estatísticas em todos os dispositivos sincronizados. Seus episódios, marcadores e progresso serão preservados.',
              'Apagar histórico',
              async () => {
                player.pause()
                await mutate(
                  Object.keys(data().lib.sessions).map((id) => ({
                    kind: 'sessions' as const,
                    data: null,
                    id,
                  })),
                  true,
                )
                notify('Histórico apagado.')
              },
            )
          }
        />
      </Section>
      <Section title="Seus dados">
        <Setting
          icon={FileDown}
          title="Exportar todos os dados da biblioteca"
          sub="JSON com metadados, preferências, progresso e histórico. Sem áudio, senhas ou tokens de acesso."
          onClick={() => saveJSON('Biblioteca', backup(data().lib))}
        />
        <Setting
          icon={Download}
          title="Exportar histórico"
          onClick={() => saveJSON('Histórico', Object.values(sessions))}
        />
        <Setting icon={Trash2} title="Remover dados locais" danger onClick={confirmReset} />
        <p className="note blockHint">
          Guarde as exportações em local privado. Títulos, notas, identificadores de arquivos e endereços
          de feeds podem conter informações pessoais. O áudio em cache permanece no perfil do navegador
          enquanto você estiver conectado.
        </p>
      </Section>
    </div>
  )
}
const licenses = [
  [
    'React, React DOM, Next.js, @next/env, @noble/hashes, Radix UI, Supabase, Tailwind CSS, fast-xml-parser, ipaddr.js, music-metadata, Zod e Zustand',
    'MIT',
  ],
  ['Dexie e Sharp', 'Apache 2.0'],
  ['Lucide React', 'ISC'],
  ['Inter', 'SIL OFL 1.1'],
]
export function About() {
  return (
    <div className="preferencesBody">
      <Heading previous="settings" />
      <div className="settingAccount">
        <img src="/brand/mark.svg" alt="" width="52" height="52" />
        <div>
          <h2>MyCasts</h2>
          <p className="note">
            Versão {version} · {DEMO ? 'Demonstração' : 'Biblioteca privada'}
          </p>
        </div>
      </div>
      <Section title="Uma biblioteca pessoal">
        <p className="reading">
          Organize e ouça seu acervo em qualquer dispositivo. Os arquivos originais ficam no seu Google
          Drive. Os downloads são cópias locais para ouvir sem internet.
        </p>
        {DEMO && (
          <p className="note blockHint">
            Os podcasts, capas e históricos são exemplos fictícios. O áudio é uma paisagem sonora
            original em repetição para testar a reprodução e a navegação. As mudanças ficam neste perfil
            do navegador.
          </p>
        )}
        <a
          className="textAction"
          target="_blank"
          rel="noreferrer"
          href="https://github.com/BernardoHille/MyCasts/tree/develop"
        >
          Abrir o projeto no GitHub
        </a>
      </Section>
      <Section title="Atalhos do teclado">
        {[
          ['Reproduzir ou pausar', 'Espaço'],
          ['Buscar', 'Ctrl ou ⌘ + K'],
          ['Voltar e avançar', '← e →'],
          ['Ajustar volume', '↑ e ↓'],
          ['Silenciar', 'M'],
          ['Fechar painel', 'Esc'],
        ].map(([title, key]) => (
          <Setting title={title} key={title}>
            <kbd>{key}</kbd>
          </Setting>
        ))}
      </Section>
      <Section title="Licenças de terceiros">
        <a href="/licencas.txt" className="textAction" target="_blank" rel="noreferrer">
          Ler licenças e avisos
        </a>
        {licenses.map(([title, license]) => (
          <Setting title={title} key={title}>
            <span>{license}</span>
          </Setting>
        ))}
      </Section>
    </div>
  )
}
