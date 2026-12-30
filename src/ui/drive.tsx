import { useEffect, useState } from 'react'
import {
  ChevronsRight,
  Cloud,
  FileAudio,
  FolderSearch,
  FolderSync,
  HardDrive,
  Link2,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { DEMO } from '@/core/model'
import { errorMessage, date, size, UserError } from '@/core/format'
import { data, update, useData, devicePrefs, notify, warn } from '@/data/store'
import { post } from '@/data/api'
import { clearGrant } from '@/media/cloud'
import { type About } from '@/drive/api'
import { directory } from '@/drive/files'
import { pick, pickerReady } from '@/drive/picker'
import { apiForAccount, chooseDriveFiles, job, scan, resetJob, useJob, busy } from '@/import/jobs'
import { Button, Heading, Section, Empty } from './base'
import { Setting, Toggle } from './preferences'
import { confirmAction, go } from './nav'

const folderReset = { folder: undefined, folders: undefined, cursor: undefined, lastScan: undefined }
async function setFolder() {
  const account = data().account!
  const api = apiForAccount()
  const [id] = await pick(account.id, true)
  if (!id) return
  const folder = await api.get(id)
  if (folder.trashed || folder.mimeType !== directory)
    throw new UserError('Escolha uma pasta disponível no Drive.')
  await devicePrefs({ ...folderReset, folder: { id: folder.id, name: folder.name } })
  notify('Pasta selecionada. Agora você pode procurar os episódios.')
}
function openScan(full: boolean) {
  if (busy(job()) || job().rows.length) {
    go('import')
    return
  }
  resetJob()
  go('import')
  void scan(full)
}
function selectFiles() {
  go('import')
  if (busy(job()) || job().rows.length) return
  resetJob()
  void chooseDriveFiles()
}
export function Drive() {
  const account = useData((s) => s.account),
    device = useData((s) => s.device)
  const [broad, prefer] = useState(!!account?.broad)
  const [about, show] = useState<About>(),
    [error, setError] = useState(''),
    [loading, setLoading] = useState(false)
  const working = useJob(busy)
  const enabled = !!account?.driveReady,
    connected = !!account?.drive
  useEffect(() => {
    if (!connected || DEMO) return
    const controller = new AbortController()
    const api = apiForAccount()
    void api
      .about(controller.signal)
      .then(async (res) => {
        if (controller.signal.aborted) return
        const id = res.user?.permissionId
        if (id && id !== data().device.driveAccount) {
          await devicePrefs({ ...(data().device.driveAccount ? folderReset : {}), driveAccount: id })
        }
        show(res)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(errorMessage(e))
      })
    return () => controller.abort()
  }, [connected])
  const authorize = async () => {
    setLoading(true)
    setError('')
    try {
      const { url } = await post<{ url: string }>('drive/authorize', { broad })
      location.assign(url)
    } catch (e) {
      setLoading(false)
      setError(errorMessage(e))
    }
  }
  function disconnect() {
    confirmAction(
      'Desconectar o Google Drive?',
      'A autorização será revogada no Google. Isso pode afetar outras sessões do aplicativo. A biblioteca, os downloads e os arquivos originais serão preservados.',
      'Desconectar',
      async () => {
        await post('drive/disconnect')
        clearGrant()
        navigator.serviceWorker?.controller?.postMessage({ type: 'logout' })
        await devicePrefs({ ...folderReset, driveAccount: undefined })
        update({ account: { ...data().account!, drive: false, broad: false } })
        show(undefined)
        setError('')
        notify('Google Drive desconectado.')
      },
    )
  }
  const quota = about?.storageQuota
  const used = Number(quota?.usage || 0),
    total = Number(quota?.limit || 0)
  return (
    <div className="preferencesBody">
      <Heading previous="settings" />
      {DEMO ? (
        <Empty
          icon={<HardDrive />}
          title="Drive disponível no modo privado"
          sub="A demonstração não acessa o Google Drive. Para testar a revisão, escolha arquivos locais. Eles ficarão apenas neste navegador."
        >
          <Button onClick={() => go('import')}>Importar arquivos locais</Button>
        </Empty>
      ) : (
        <>
          {connected && (
            <Section title="Conta conectada">
              <Setting
                icon={Cloud}
                title={about?.user?.displayName || 'Google Drive'}
                sub={about?.user?.emailAddress || 'Consultando a conta…'}
              />
              <Setting
                icon={ShieldCheck}
                title={account.broad ? 'Leitura de todo o Drive' : 'Acesso a arquivos selecionados'}
                sub="A autorização é independente do login no MyCasts."
              />
              {quota && (
                <div className="diskFigure">
                  <div>
                    <strong>{size(used)}</strong>{' '}
                    {total ? 'de ' + size(total) + ' utilizados' : 'utilizados na conta'}
                  </div>
                  {!!total && (
                    <div className="diskBar">
                      <span style={{ width: Math.min(100, (used / total) * 100) + '%' }} />
                    </div>
                  )}
                  <p className="note">Os limites da conta podem incluir outros serviços do Google.</p>
                </div>
              )}
            </Section>
          )}
          {connected && (
            <Section title="Minha pasta">
              <Setting
                link={undefined}
                icon={FolderSearch}
                title={device.folder?.name || 'Escolher pasta do Drive'}
                sub={
                  device.folder
                    ? 'Toque para alterar a pasta de origem e de envio.'
                    : 'A seleção não reorganiza os arquivos existentes.'
                }
                onClick={() => void setFolder().catch(warn)}
                disabled={working || !pickerReady()}
              />
              {device.folder && (
                <>
                  <Setting
                    icon={FolderSync}
                    title={device.cursor ? 'Sincronizar alterações' : 'Procurar episódios na pasta'}
                    sub={
                      device.lastScan
                        ? 'Última varredura em ' +
                          date(device.lastScan) +
                          ' às ' +
                          new Date(device.lastScan).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Inclui as subpastas às quais o aplicativo tem acesso.'
                    }
                    onClick={() => openScan(false)}
                  />
                  {device.cursor && (
                    <Setting
                      icon={RefreshCw}
                      title="Verificar toda a pasta novamente"
                      onClick={() => openScan(true)}
                    />
                  )}
                </>
              )}
              <Setting
                icon={FileAudio}
                title="Escolher arquivos do Drive"
                onClick={selectFiles}
                disabled={!pickerReady()}
              />
              {!account.broad && (
                <p className="note blockHint">
                  O modo restrito só vê arquivos compartilhados com este app ou criados por ele. Escolher
                  uma pasta pode deixar episódios existentes de fora. Use a seleção individual ou
                  autorize a leitura ampliada.
                </p>
              )}
            </Section>
          )}
          <Section title={connected ? 'Permissões' : 'Conectar ao Google Drive'}>
            <p className="reading">
              O MyCasts reproduz o áudio diretamente do seu Drive. Com o acesso padrão, pode ler e
              gerenciar arquivos que você escolher e criar novas cópias de arquivos enviados. O app não
              apaga nem substitui originais.
            </p>
            <Toggle
              title="Permitir leitura de todo o Drive"
              sub="Opcional. Permite descobrir arquivos existentes e acompanhar mudanças nas subpastas. O Google concede leitura a toda a conta. O MyCasts só importa os itens confirmados."
              value={broad}
              onChange={prefer}
            />
            {(!enabled || !pickerReady()) && (
              <div className="setupHint">
                <Lock size={18} />
                <div>
                  <strong>Configuração do Google pendente</strong>
                  <p className="note">
                    {!enabled ? 'Configure o cliente OAuth do Google no servidor. ' : ''}
                    {!pickerReady()
                      ? 'Ative o Google Picker e configure a chave restrita e o número do projeto. '
                      : ''}
                    Depois, reinicie a aplicação.
                  </p>
                  <a
                    href="https://github.com/BernardoHille/MyCasts/blob/develop/docs/GOOGLE_DRIVE_SETUP.md"
                    rel="noreferrer"
                    target="_blank"
                    className="textAction"
                  >
                    Abrir instruções
                    <ChevronsRight size={15} />
                  </a>
                </div>
              </div>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="flow">
              <Button
                disabled={!enabled || loading || working}
                className="primary"
                onClick={() => void authorize()}
              >
                <Link2 size={17} />
                {connected ? 'Reconectar ao Google' : 'Conectar ao Google'}
              </Button>
              {connected && (
                <Button disabled={working} className="danger" onClick={disconnect}>
                  <LogOut size={17} />
                  Desconectar
                </Button>
              )}
            </div>
          </Section>
        </>
      )}
    </div>
  )
}
