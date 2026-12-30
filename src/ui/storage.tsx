import { useCallback, useEffect, useState } from 'react'
import {
  Download,
  Trash2,
  Images,
  RefreshCw,
  HardDrive,
  ShieldCheck,
  ArchiveRestore,
} from 'lucide-react'
import { DEMO, type Device } from '@/core/model'
import { count, number, size } from '@/core/format'
import { cacheBudget, evict } from '@/media/cache'
import { data, devicePrefs, localDB, notify, useData, warn } from '@/data/store'
import { clearImages, forgetBrowser, measure } from '@/data/device'
import { Button, Heading, Icon, Section, Field } from './base'
import { Setting, Toggle, Option } from './preferences'
import { confirmAction } from './nav'
import { clearCompleted } from './downloads'
const limits = [0, 250, 500, 1024, 2048, 5120, 10240]
export function confirmReset() {
  confirmAction(
    DEMO ? 'Reiniciar demonstração?' : 'Remover dados locais?',
    DEMO
      ? 'A demonstração voltará ao início. Serão apagados os arquivos importados neste navegador, downloads e alterações desta demonstração. Os arquivos originais do dispositivo não serão afetados.'
      : 'Os downloads, o cache, as pesquisas deste dispositivo e as preferências locais serão apagados. Os originais do Google Drive e os dados sincronizados serão mantidos.',
    'Remover dados locais',
    () => forgetBrowser(false),
  )
}
export function Trusted() {
  const device = useData((s) => s.device)
  if (DEMO) return null
  return (
    <Toggle
      title="Confiar neste dispositivo"
      sub="Permite abrir a biblioteca sem internet. Ative só em um perfil pessoal. Qualquer pessoa com acesso ao perfil poderá abrir o acervo."
      value={device.trusted}
      onChange={(trusted) => void devicePrefs({ trusted }).catch(warn)}
    />
  )
}
export function Storage() {
  const device = useData((s) => s.device),
    saved = useData((s) => s.downloads)
  const [stats, set] = useState<Awaited<ReturnType<typeof measure>>>()
  const [message, show] = useState(''),
    [busy, loading] = useState(false)
  const [custom, choose] = useState(!limits.includes(device.cacheMB))
  const [value, change] = useState(String(device.cacheMB || 512))
  const refresh = useCallback(async () => {
    loading(true)
    try {
      set(await measure())
      show('')
    } catch {
      show('O navegador não disponibilizou a estimativa completa de uso.')
    } finally {
      loading(false)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  const actions = (v: Partial<Device>) => void devicePrefs(v).catch(warn)
  async function budget(mb: number) {
    const max = Math.floor((await cacheBudget(mb, stats?.cache || 0)) / 1024 ** 2)
    const changeLimit = async () => {
      const db = localDB()
      await devicePrefs({ cacheMB: mb })
      await evict(db, max * 1024 ** 2, await db.read('playing'))
      choose(!limits.includes(mb))
      await refresh()
      if (mb > max) notify('Limite reduzido automaticamente conforme o espaço disponível.')
    }
    if ((stats?.cache ?? 0) > max * 1024 ** 2) {
      choose(!limits.includes(data().device.cacheMB))
      confirmAction(
        'Reduzir o cache?',
        'Os trechos usados há mais tempo serão descartados primeiro. Downloads completos ou em andamento serão mantidos.',
        'Alterar limite',
        changeLimit,
      )
    } else await changeLimit()
  }
  const used = stats?.used || 0,
    total = stats?.quota || 0
  const amount = (v?: number) => (v === undefined ? 'Calculando…' : size(v))
  const ready = saved.filter((d) => d.state === 'ready').length
  const disabled = typeof navigator === 'undefined' || !navigator.storage?.persist
  return (
    <div className="preferencesBody">
      <Heading previous="settings">
        <Icon label="Atualizar estimativas" onClick={() => void refresh()} disabled={busy}>
          <RefreshCw size={19} className={busy ? 'spin' : ''} />
        </Icon>
      </Heading>
      <Section title="Neste dispositivo">
        <div className="diskFigure">
          <div>
            {stats && total ? (
              <>
                <strong>{size(used)}</strong> de {size(total)} em uso
              </>
            ) : stats ? (
              'Cota não informada'
            ) : (
              'Calculando espaço…'
            )}
          </div>
          {total > 0 && (
            <div
              className="diskBar"
              role="img"
              aria-label={number((used / total) * 100, 2) + '% da cota em uso'}
            >
              <span style={{ width: Math.min(100, (100 * used) / total) + '%' }} />
            </div>
          )}
          <p className="note">
            {message ||
              (stats?.available != null
                ? size(stats.available) + ' livres segundo o navegador. O limite pode mudar.'
                : 'O navegador pode mudar o limite de armazenamento.')}
          </p>
        </div>
        <Setting title="Cache temporário de áudio" sub="Trechos ouvidos recentemente">
          <span>{amount(stats?.cache)}</span>
        </Setting>
        <Setting
          title="Downloads offline"
          sub={
            count(ready, 'episódio verificado', 'episódios verificados') +
            (saved.length > ready ? ' · ' + (saved.length - ready) + ' na fila ou incompletos' : '')
          }
          link="downloads"
        >
          <span>{amount(stats?.downloads)}</span>
        </Setting>
        {DEMO && !!stats?.local && (
          <Setting title="Importações da demonstração" sub={count(stats.count, 'arquivo')}>
            <span>{amount(stats.local)}</span>
          </Setting>
        )}
        <Setting title="Cache de imagens">
          <span>{amount(stats?.art)}</span>
        </Setting>
        <Setting title="Cache do aplicativo">
          <span>{amount(stats?.app)}</span>
        </Setting>
        <p className="note blockHint">
          Os valores são estimativas. A cota inclui também metadados, capas anexadas à biblioteca e
          outros dados deste site.
        </p>
      </Section>
      <Section title="Cache e rede">
        <Option
          title="Limite do cache temporário"
          sub="O tamanho efetivo se adapta ao espaço livre."
          options={{
            ...Object.fromEntries(limits.map((mb) => [mb, mb ? size(mb * 1024 ** 2) : 'Desativado'])),
            custom: 'Personalizado',
          }}
          value={custom ? 'custom' : String(device.cacheMB)}
          onChange={(v) => {
            if (v === 'custom') choose(true)
            else void budget(+v).catch(warn)
          }}
        />
        {custom && (
          <form
            className="customBudget"
            onSubmit={(e) => {
              e.preventDefault()
              void budget(+value).catch(warn)
            }}
          >
            <Field label="Limite em MB">
              <input
                type="number"
                min={1}
                max={1048576}
                step={1}
                value={value}
                required
                onChange={(e) => change(e.target.value)}
              />
            </Field>
            <Button type="submit">Aplicar</Button>
          </form>
        )}
        <Toggle
          title="Pré-carregar parte do episódio"
          sub="Busca um trecho à frente durante a reprodução."
          value={!!device.preloadCurrent}
          disabled={!device.cacheMB}
          onChange={(preloadCurrent) => actions({ preloadCurrent })}
        />
        <Toggle
          title="Pré-carregar próximo episódio"
          sub="Guarda o início do próximo item da fila."
          value={device.preload}
          disabled={!device.cacheMB || device.autoDownload}
          onChange={(preload) => actions({ preload })}
        />
        <Toggle
          title="Baixar automaticamente os próximos episódios"
          sub="Baixa o próximo da fila por inteiro. Fica em Downloads até você remover."
          value={device.autoDownload}
          onChange={(autoDownload) => actions({ autoDownload })}
        />
        <Toggle
          title="Economizar dados móveis"
          sub="Impede pré-carga e downloads automáticos fora do Wi-Fi ou da rede cabeada, inclusive se a conexão for desconhecida. Downloads manuais continuam disponíveis."
          value={device.saveData}
          onChange={(saveData) => actions({ saveData })}
        />
      </Section>
      <Section title="Acesso offline">
        <Trusted />
        <Setting
          icon={ShieldCheck}
          title={
            stats?.persistent
              ? 'Armazenamento persistente concedido'
              : 'Solicitar armazenamento persistente'
          }
          sub={
            disabled
              ? 'Recurso indisponível neste navegador.'
              : 'O navegador decide se pode proteger os downloads da limpeza automática.'
          }
          disabled={disabled || stats?.persistent}
          onClick={async () => {
            try {
              const ok = await navigator.storage.persist()
              notify(
                ok
                  ? 'Armazenamento persistente ativado.'
                  : 'O navegador ainda não concedeu persistência.',
              )
              await refresh()
            } catch {
              notify('O navegador não pôde conceder persistência.')
            }
          }}
        />
        <Setting icon={Download} title="Gerenciar downloads" link="downloads" />
      </Section>
      <Section title="Liberar espaço">
        <Setting
          icon={HardDrive}
          title="Limpar cache temporário"
          sub="Preserva seus downloads e a fila."
          onClick={() =>
            confirmAction(
              'Limpar cache temporário?',
              'Os trechos de streaming serão descartados. A próxima reprodução poderá consumir dados.',
              'Limpar cache',
              async () => {
                await evict(localDB(), 0)
                await refresh()
                notify('Cache temporário limpo.')
              },
            )
          }
        />
        <Setting
          icon={Images}
          title="Limpar cache de imagens"
          sub="As capas salvas nos metadados permanecem disponíveis."
          onClick={() =>
            confirmAction(
              'Limpar cache de imagens?',
              'As imagens em cache serão recuperadas na próxima visita online.',
              'Limpar',
              async () => {
                await clearImages()
                await refresh()
                notify('Cache de imagens limpo.')
              },
            )
          }
        />
        <Setting
          icon={ArchiveRestore}
          title="Remover episódios já ouvidos"
          onClick={() => clearCompleted(() => void refresh())}
        />
        <Setting icon={Trash2} danger title="Remover dados locais" onClick={confirmReset} />
        <p className="note blockHint">
          Nenhuma destas ações apaga arquivos no Google Drive. O navegador ou o sistema pode liberar
          espaço e remover dados locais. Confira seus downloads antes de sair de casa.
        </p>
      </Section>
    </div>
  )
}
