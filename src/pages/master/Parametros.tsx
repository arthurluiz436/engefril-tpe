import { useEffect, useState } from 'react'
import { supabase, mensagemErro } from '../../lib/supabase'
import { useBase } from '../../lib/base'
import { dataBR, hojeISO, reais } from '../../lib/formato'
import { diasUteisEntre, ROTULO_AUSENCIA } from '../../lib/agenda'
import { minutosIntervalo } from '../../lib/dados'
import { Aviso, Cabecalho, Campo, Icone, useAvisar, useConfirmar } from '../../components/ui'

type Aba = 'projetistas' | 'jornada' | 'feriados' | 'ferias' | 'catalogo' | 'listas'

export default function Parametros() {
  const { base, recarregar } = useBase()
  const avisar = useAvisar()
  const { confirmar, elemento } = useConfirmar()
  const [aba, setAba] = useState<Aba>('projetistas')
  const [recursos, setRecursos] = useState<any[]>([])
  const [custos, setCustos] = useState<any[]>([])
  const [params, setParams] = useState<any[]>([])
  const [feriados, setFeriados] = useState<any[]>([])
  const [catalogo, setCatalogo] = useState<any[]>([])
  const [depara, setDepara] = useState<any[]>([])
  const [listas, setListas] = useState<any[]>([])
  const [np, setNp] = useState<any | null>(null)

  const carregar = () => {
    supabase.from('recursos').select('*').order('id').then(({ data }) => setRecursos(data ?? []))
    supabase.from('custos_hh').select('*').order('vigente_desde', { ascending: false }).then(({ data }) => setCustos(data ?? []))
    supabase.from('parametros').select('*').order('vigente_desde', { ascending: false }).then(({ data }) => setParams(data ?? []))
    supabase.from('feriados').select('*').order('data').then(({ data }) => setFeriados(data ?? []))
    supabase.from('catalogo_grupos').select('*').order('ordem').then(({ data }) => setCatalogo(data ?? []))
    supabase.from('grupos_depara').select('*').order('principal').then(({ data }) => setDepara(data ?? []))
    supabase.from('listas').select('*').order('tipo').order('ordem').then(({ data }) => setListas(data ?? []))
  }
  useEffect(carregar, [])
  const exec = async (p: PromiseLike<{ error: any }>, ok: string) => { const { error } = await p; avisar(error ? 'erro' : 'ok', error ? mensagemErro(error) : ok); carregar(); recarregar() }

  const custoAtual = (rid: number) => custos.filter((c) => c.recurso_id === rid && c.vigente_desde <= hojeISO())[0]
  async function novoCusto(r: any) {
    const v = prompt(`Novo custo H/H de ${r.nome} (R$/h):`, custoAtual(r.id)?.valor ?? ''); if (!v) return
    const valor = Number(v.replace(',', '.')); if (!(valor > 0)) return avisar('erro', 'Valor inválido.')
    const desde = prompt('Vigente a partir de (AAAA-MM-DD). Apontamentos anteriores mantêm o custo antigo:', hojeISO()); if (!desde || !/^\d{4}-\d{2}-\d{2}$/.test(desde)) return
    if (!(await confirmar('Novo custo H/H', <>Registrar <strong>{reais(valor)}</strong>/h para {r.nome} a partir de {dataBR(desde)}? Os custos dos apontamentos a partir dessa data serão recalculados.</>))) return
    exec(supabase.from('custos_hh').upsert({ recurso_id: r.id, valor, vigente_desde: desde }, { onConflict: 'recurso_id,vigente_desde' }), 'Custo registrado com vigência.')
  }
  const atual = params.find((p) => p.vigente_desde <= hojeISO())
  // migração da jornada flexível ainda não aplicada no banco → coluna não vem na leitura
  const semFlex = recursos.length > 0 && !('jornada_flexivel' in recursos[0])
  return (
    <div className="stack">
      {elemento}
      <Cabecalho titulo="Parâmetros" texto="Regras de cálculo de horas e custos. Custos e jornada são versionados por vigência: uma mudança vale a partir da data informada e preserva a interpretação dos lançamentos antigos." />
      <div className="row" role="tablist">{([['projetistas', 'Projetistas e custo H/H'], ['jornada', 'Jornada e hora extra'], ['feriados', 'Feriado / dias atípicos'], ['ferias', 'Férias'], ['catalogo', 'Catálogo de grupos'], ['listas', 'Listas']] as [Aba, string][]).map(([k, t]) =>
        <button key={k} role="tab" aria-selected={aba === k} className={`btn ${aba === k ? '' : 'sec'}`} onClick={() => setAba(k)}>{t}</button>)}</div>

      {aba === 'projetistas' && (
        <>
          <NovaJornada recursos={recursos} custos={custos} params={params} exec={exec} confirmar={confirmar} avisar={avisar} semFlex={semFlex} novoCusto={novoCusto} />
          <Jornada44 recursos={recursos} custos={custos} params={params} />
        </>
      )}

      {aba === 'jornada' && atual && (
        <div className="card stack">
          <h2>Parâmetros vigentes desde {atual.vigente_desde === '2000-01-01' ? 'o início' : dataBR(atual.vigente_desde)}</h2>
          <table className="tabela"><tbody>{([
            ['Início antecipado', String(atual.inicio_antecipado).slice(0, 5)], ['Jornada seg–qui (com almoço)', atual.jornada_seg_qui], ['Jornada sexta (com almoço)', atual.jornada_sex],
            ['Almoço', `${String(atual.almoco_inicio).slice(0, 5)}–${String(atual.almoco_fim).slice(0, 5)}`], ['Adicional H.E. dia útil', `${Number(atual.adic_dia_util) * 100}%`],
            ['Adicional H.E. sábado', `${Number(atual.adic_sabado) * 100}%`], ['Adicional H.E. domingo/feriado', `${Number(atual.adic_dom_feriado) * 100}%`],
            ['Descontar feriados da capacidade', atual.descontar_feriados_capacidade ? 'Sim' : 'Não'], ['O.S. internas', `código menor que ${atual.os_interna_limite}`],
          ] as [string, string][]).map(([a, b]) => <tr key={a}><td>{a}</td><td><strong>{b}</strong></td></tr>)}</tbody></table>
          {!np ? <button className="btn sec" onClick={() => setNp({ ...atual, vigente_desde: hojeISO(), id: undefined, criado_em: undefined })}>Criar nova vigência</button> : (
            <div className="stack">
              <Aviso tipo="atencao">A nova vigência muda o cálculo dos apontamentos a partir da data escolhida. Os anteriores continuam com as regras antigas.</Aviso>
              <div className="grid4">
                <Campo rotulo="Vigente a partir de"><input type="date" value={np.vigente_desde} onChange={(e) => setNp({ ...np, vigente_desde: e.target.value })} /></Campo>
                <Campo rotulo="Adicional dia útil (0,60 = 60%)"><input type="number" step="0.01" value={np.adic_dia_util} onChange={(e) => setNp({ ...np, adic_dia_util: e.target.value })} /></Campo>
                <Campo rotulo="Adicional sábado"><input type="number" step="0.01" value={np.adic_sabado} onChange={(e) => setNp({ ...np, adic_sabado: e.target.value })} /></Campo>
                <Campo rotulo="Adicional dom./feriado"><input type="number" step="0.01" value={np.adic_dom_feriado} onChange={(e) => setNp({ ...np, adic_dom_feriado: e.target.value })} /></Campo>
                <Campo rotulo="Almoço início"><input type="time" value={String(np.almoco_inicio).slice(0, 5)} onChange={(e) => setNp({ ...np, almoco_inicio: e.target.value })} /></Campo>
                <Campo rotulo="Almoço fim"><input type="time" value={String(np.almoco_fim).slice(0, 5)} onChange={(e) => setNp({ ...np, almoco_fim: e.target.value })} /></Campo>
                <Campo rotulo="Jornada seg–qui (hh:mm)"><input value={np.jornada_seg_qui} onChange={(e) => setNp({ ...np, jornada_seg_qui: e.target.value })} /></Campo>
                <Campo rotulo="Jornada sexta (hh:mm)"><input value={np.jornada_sex} onChange={(e) => setNp({ ...np, jornada_sex: e.target.value })} /></Campo>
              </div>
              <label className="row small" style={{ gap: 6 }}><input type="checkbox" style={{ width: 16, minHeight: 0 }} checked={np.descontar_feriados_capacidade} onChange={(e) => setNp({ ...np, descontar_feriados_capacidade: e.target.checked })} /> Descontar feriados da capacidade</label>
              <div className="row"><button className="btn sec" onClick={() => setNp(null)}>Cancelar</button>
                <button className="btn" onClick={async () => { if (await confirmar('Nova vigência', <>Gravar parâmetros válidos a partir de {dataBR(np.vigente_desde)}?</>)) { const { id, criado_em, ...r } = np; void id; void criado_em; await exec(supabase.from('parametros').insert(r), 'Nova vigência gravada.'); setNp(null) } }}>Gravar vigência</button></div>
            </div>)}
        </div>
      )}

      {aba === 'feriados' && <DiasAtipicos feriados={feriados} atual={atual} exec={exec} confirmar={confirmar} />}
      {aba === 'ferias' && <Ferias recursos={recursos} base={base} exec={exec} confirmar={confirmar} />}

      {aba === 'catalogo' && (
        <div className="grid2">
          <div className="card stack"><div className="row" style={{ justifyContent: 'space-between' }}><h2>Principal › grupo</h2>
            <button className="btn sec pequeno" onClick={() => { const p = prompt('Principal (ex.: EQUIPAMENTO):')?.trim().toUpperCase(); const g = p && prompt('Grupo:')?.trim().toUpperCase(); if (p && g) exec(supabase.from('catalogo_grupos').insert({ principal: p, grupo: g, ordem: catalogo.length + 1 }), 'Grupo incluído.') }}><Icone n="mais" /> Novo grupo</button></div>
            <div className="rolagem" style={{ maxHeight: 520 }}><table className="tabela"><thead><tr><th>Principal</th><th>Grupo</th><th>Ativo</th></tr></thead>
              <tbody>{catalogo.map((c) => <tr key={c.id}><td>{c.principal}</td><td>{c.grupo}</td><td><input type="checkbox" style={{ width: 16, minHeight: 0 }} checked={c.ativo} onChange={(e) => exec(supabase.from('catalogo_grupos').update({ ativo: e.target.checked }).eq('id', c.id), 'Atualizado.')} aria-label="Ativo" /></td></tr>)}</tbody></table></div></div>
          <div className="card stack"><h2>De-para da importação</h2><p className="muted small" style={{ margin: 0 }}>Grafias antigas convertidas para o grupo padronizado ao importar. O texto original fica guardado em cada TPE.</p>
            <table className="tabela"><thead><tr><th>Principal</th><th>Na planilha</th><th>Padronizado</th></tr></thead><tbody>{depara.map((d) => <tr key={d.principal + d.grupo_original}><td>{d.principal}</td><td>{d.grupo_original}</td><td>{d.grupo_padronizado}</td></tr>)}</tbody></table></div>
        </div>
      )}

      {aba === 'listas' && (
        <div className="grid2">{['nivel', 'classificacao', 'vendedor', 'projeto_engefril'].map((t) => (
          <div key={t} className="card"><div className="row" style={{ justifyContent: 'space-between' }}><h3>{{ nivel: 'Nível', classificacao: 'Classificação', vendedor: 'Vendedores', projeto_engefril: 'Projeto Engefril' }[t]}</h3>
            <button className="btn sec pequeno" onClick={() => { const v = prompt('Novo valor:')?.trim().toUpperCase(); if (v) exec(supabase.from('listas').insert({ tipo: t, valor: v, ordem: listas.filter((l) => l.tipo === t).length }), 'Incluído.') }}><Icone n="mais" /></button></div>
            <div className="row" style={{ marginTop: 8 }}>{listas.filter((l) => l.tipo === t).map((l) => <span key={l.valor} className="chip">{l.valor}</span>)}</div>
            {t === 'vendedor' && <p className="muted small">Vendedores também são reconhecidos a partir das O.S. importadas.</p>}</div>))}</div>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- Feriado / dias atípicos
const TIPOS: Record<string, { rot: string; ajuda: string; pct: boolean; cor: string }> = {
  FERIADO: { rot: 'Feriado', ajuda: 'Sem expediente. Todas as horas trabalhadas são hora extra a 100%.', pct: false, cor: 'vermelho' },
  NAO_TRABALHADO: { rot: 'Dia útil não trabalhado', ajuda: 'Ponte, folga coletiva etc. Sem expediente: todas as horas trabalhadas são hora extra com o percentual informado.', pct: true, cor: 'ambar' },
  DIA_NORMAL: { rot: 'Dia normal (sem hora extra)', ajuda: 'Ex.: sábado compensado. Conta como dia útil: dentro da jornada é hora normal, sem adicional.', pct: false, cor: 'verde' },
  PERCENTUAL: { rot: 'Hora extra com % próprio', ajuda: 'Mantém a regra do dia (sábado, domingo ou dia útil), mas a hora extra usa o percentual informado.', pct: true, cor: 'azul' },
}
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const semanaDe = (d: string) => SEMANA[new Date(`${String(d).slice(0, 10)}T12:00:00Z`).getUTCDay()]

function DiasAtipicos({ feriados, atual, exec, confirmar }: {
  feriados: any[]; atual: any; exec: (p: PromiseLike<{ error: any }>, ok: string) => Promise<void>
  confirmar: (titulo: string, texto: any, ok?: string, perigo?: boolean) => Promise<boolean>
}) {
  const semTipo = feriados.length > 0 && !('tipo' in feriados[0])
  const [nf, setNf] = useState({ data: '', tipo: 'FERIADO', pct: '100', descricao: '' })
  const [ano, setAno] = useState(hojeISO().slice(0, 4))
  const t = TIPOS[nf.tipo]
  const pctNum = Number(String(nf.pct).replace(',', '.'))
  const erro = !nf.data ? 'Informe a data.' : nf.descricao.trim().length < 2 ? 'Descreva o dia.' : t.pct && !(pctNum >= 0 && pctNum <= 300) ? 'Percentual entre 0 e 300.' : null
  const anos = [...new Set([hojeISO().slice(0, 4), ...feriados.map((f) => String(f.data).slice(0, 4))])].sort().reverse()
  const lista = feriados.filter((f) => String(f.data).startsWith(ano)).sort((a, b) => String(a.data).localeCompare(String(b.data)))
  const regra = (f: any) => {
    const tipo = f.tipo ?? 'FERIADO'
    if (tipo === 'FERIADO') return `tudo hora extra a ${Math.round(Number(atual?.adic_dom_feriado ?? 1) * 100)}%`
    if (tipo === 'DIA_NORMAL') return 'horas normais na jornada, sem adicional'
    if (tipo === 'NAO_TRABALHADO') return `tudo hora extra a ${Math.round(Number(f.adicional_he) * 100)}%`
    return `hora extra do dia a ${Math.round(Number(f.adicional_he) * 100)}%`
  }
  const escolherTipo = (k: string) => setNf({ ...nf, tipo: k, pct: k === 'PERCENTUAL' && nf.pct === '100' ? '50' : k === 'NAO_TRABALHADO' && !nf.pct ? '100' : nf.pct })
  async function incluir() {
    if (erro) return
    const reg: any = { data: nf.data, descricao: nf.descricao.trim() }
    if (!semTipo) { reg.tipo = nf.tipo; reg.adicional_he = t.pct ? pctNum / 100 : null }
    const existe = feriados.some((f) => String(f.data).slice(0, 10) === nf.data)
    if (existe && !(await confirmar('Substituir dia', `Já existe um registro em ${dataBR(nf.data)}. Substituir?`))) return
    await exec(supabase.from('feriados').upsert(reg, { onConflict: 'data' }), existe ? 'Dia atualizado.' : 'Dia incluído.')
    setNf({ data: '', tipo: nf.tipo, pct: nf.pct, descricao: '' })
  }
  const dia = nf.data ? semanaDe(nf.data) : ''
  const fimDeSemana = dia === 'sáb' || dia === 'dom'
  return (
    <div className="stack">
      <div className="card stack">
        <div><h2 style={{ margin: 0 }}>Incluir feriado ou dia atípico</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Vale para o cálculo de horas normais, horas extras e custos dos apontamentos desse dia. Ao mudar um dia, os lançamentos dele são recalculados.</p></div>
        {semTipo && <Aviso tipo="atencao">Para usar dias atípicos (não trabalhado, dia normal ou percentual próprio), aplique a migração <code>20261122000008_dias_atipicos_equipe.sql</code> no Supabase. Até lá só é possível cadastrar feriados.</Aviso>}
        <div className="segmentos rolavel" role="radiogroup" aria-label="Tipo de dia">
          {Object.entries(TIPOS).map(([k, v]) => (
            <button key={k} type="button" role="radio" aria-checked={nf.tipo === k} aria-pressed={nf.tipo === k} disabled={semTipo && k !== 'FERIADO'} onClick={() => escolherTipo(k)}>{v.rot}</button>))}
        </div>
        <p className="small" style={{ margin: 0 }}>{t.ajuda}</p>
        <div className="grid4">
          <Campo rotulo="Data"><input type="date" value={nf.data} onChange={(e) => setNf({ ...nf, data: e.target.value })} /></Campo>
          <Campo rotulo="Descrição"><input value={nf.descricao} maxLength={80} placeholder={nf.tipo === 'FERIADO' ? 'Ex.: Aniversário da cidade' : nf.tipo === 'DIA_NORMAL' ? 'Ex.: Sábado compensado' : 'Ex.: Ponte do feriado'} onChange={(e) => setNf({ ...nf, descricao: e.target.value })} /></Campo>
          {t.pct && <Campo rotulo="Adicional de hora extra (%)" ajuda="Ex.: 50, 60, 75 ou 100"><input type="number" min={0} max={300} step={5} value={nf.pct} onChange={(e) => setNf({ ...nf, pct: e.target.value })} /></Campo>}
          <div style={{ alignSelf: 'end' }}><button className="btn" disabled={!!erro} onClick={incluir} title={erro ?? ''}><Icone n="mais" /> Incluir</button></div>
        </div>
        {nf.data && <p className="muted small" style={{ margin: 0 }}>{dataBR(nf.data)} é {dia}.
          {nf.tipo === 'DIA_NORMAL' && !fimDeSemana ? ' Esse dia já é dia útil; “dia normal” serve para sábado ou domingo.' : ''}
          {nf.tipo === 'NAO_TRABALHADO' && fimDeSemana ? ' Fim de semana já é sem expediente; para mudar o percentual, use “% próprio”.' : ''}</p>}
      </div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>Cadastrados</h2>
          <select value={ano} onChange={(e) => setAno(e.target.value)} style={{ maxWidth: 120 }} aria-label="Ano">{anos.map((a) => <option key={a}>{a}</option>)}</select>
        </div>
        {lista.length === 0 ? <p className="muted small">Nenhum feriado ou dia atípico em {ano}.</p> : (
          <table className="tabela"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th>Regra de cálculo</th><th></th></tr></thead>
            <tbody>{lista.map((f) => { const tipo = TIPOS[f.tipo ?? 'FERIADO'] ?? TIPOS.FERIADO; return (
              <tr key={f.data}><td className="sem-quebra">{dataBR(f.data)} <span className="muted small">{semanaDe(f.data)}</span></td>
                <td><span className={`badge ${tipo.cor}`}>{tipo.rot}</span></td><td>{f.descricao}</td><td className="small">{regra(f)}</td>
                <td><button className="btn fantasma pequeno" aria-label={`Remover ${dataBR(f.data)}`} onClick={async () => { if (await confirmar('Remover dia', `Remover ${dataBR(f.data)}? Os lançamentos desse dia voltam a ser calculados como dia comum.`, 'Remover', true)) exec(supabase.from('feriados').delete().eq('data', f.data), 'Removido.') }}><Icone n="lixo" /></button></td></tr>) })}</tbody></table>)}
        <p className="muted small">Inclua também os feriados municipais. Feriado e dia útil não trabalhado ficam fora da capacidade e da contagem de dias úteis dos prazos.</p>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- Férias e ausências
function Ferias({ recursos, base, exec, confirmar }: {
  recursos: any[]; base: any; exec: (p: PromiseLike<{ error: any }>, ok: string) => Promise<void>
  confirmar: (titulo: string, texto: any, ok?: string, perigo?: boolean) => Promise<boolean>
}) {
  const [lista, setLista] = useState<any[] | null>(null)
  const [semTabela, setSemTabela] = useState(false)
  const [nf, setNf] = useState({ recurso_id: '', tipo: 'FERIAS', inicio: '', fim: '', observacao: '' })
  const carregar = () => supabase.from('ausencias').select('*').order('inicio', { ascending: false }).then(({ data, error }) => { setSemTabela(!!error); setLista(data ?? []) })
  useEffect(() => { carregar() }, [])
  const gravar = async (p: PromiseLike<{ error: any }>, ok: string) => { await exec(p, ok); carregar() }
  const feriados: Set<string> = base?.feriados ?? new Set()
  const nome = (id: any) => recursos.find((r) => String(r.id) === String(id))?.nome ?? '—'
  const erro = !nf.recurso_id ? 'Escolha o projetista.' : !nf.inicio || !nf.fim ? 'Informe início e fim.' : nf.fim < nf.inicio ? 'O fim é antes do início.' : null
  const uteis = nf.inicio && nf.fim && nf.fim >= nf.inicio ? diasUteisEntre(nf.inicio, nf.fim, feriados) : 0
  // TPEs em aberto da pessoa planejadas dentro do período (vão precisar ser reprogramadas)
  const afetadas = (rec: any, ini: string, fim: string) => (base?.tpes ?? []).filter((t: any) => String(t.responsavel_id) === String(rec) && t.status !== 'FINALIZADA' && !t.arquivada
    && t.data_inicio && t.prazo && String(t.data_inicio).slice(0, 10) <= fim && String(t.prazo).slice(0, 10) >= ini)
  const afetadasNovo = erro ? [] : afetadas(nf.recurso_id, nf.inicio, nf.fim)
  async function incluir() {
    if (erro) return
    const sobrepoe = (lista ?? []).find((a) => String(a.recurso_id) === nf.recurso_id && a.inicio <= nf.fim && a.fim >= nf.inicio)
    if (sobrepoe && !(await confirmar('Período sobreposto', `${nome(nf.recurso_id)} já tem ${ROTULO_AUSENCIA[sobrepoe.tipo] ?? 'ausência'} de ${dataBR(sobrepoe.inicio)} a ${dataBR(sobrepoe.fim)}. Incluir mesmo assim?`))) return
    await gravar(supabase.from('ausencias').insert({ recurso_id: Number(nf.recurso_id), tipo: nf.tipo, inicio: nf.inicio, fim: nf.fim, observacao: nf.observacao.trim() || null }),
      `${ROTULO_AUSENCIA[nf.tipo]} de ${nome(nf.recurso_id)} incluída.`)
    setNf({ ...nf, inicio: '', fim: '', observacao: '' })
  }
  const hoje = hojeISO()
  const proximas = (lista ?? []).filter((a) => a.fim >= hoje).sort((a, b) => a.inicio.localeCompare(b.inicio))
  const passadas = (lista ?? []).filter((a) => a.fim < hoje)
  const linha = (a: any) => {
    const af = afetadas(a.recurso_id, a.inicio, a.fim)
    return (
      <tr key={a.id}>
        <td><strong>{nome(a.recurso_id)}</strong></td>
        <td><span className="badge dourado">{ROTULO_AUSENCIA[a.tipo] ?? a.tipo}</span></td>
        <td className="sem-quebra">{dataBR(a.inicio)} a {dataBR(a.fim)}</td>
        <td className="num">{diasUteisEntre(a.inicio, a.fim, feriados)}</td>
        <td className="small">{a.observacao}{af.length > 0 && a.fim >= hoje && <div className="texto-atraso">TPEs planejadas no período: {af.map((t: any) => t.codigo).join(', ')}</div>}</td>
        <td><button className="btn fantasma pequeno" aria-label="Remover" onClick={async () => { if (await confirmar('Remover período', `Remover ${ROTULO_AUSENCIA[a.tipo] ?? 'ausência'} de ${nome(a.recurso_id)} (${dataBR(a.inicio)} a ${dataBR(a.fim)})?`, 'Remover', true)) gravar(supabase.from('ausencias').delete().eq('id', a.id), 'Removido.') }}><Icone n="lixo" /></button></td>
      </tr>)
  }
  if (semTabela) return <Aviso tipo="atencao">Para cadastrar férias, aplique a migração <code>20261122000009_os_ferias.sql</code> no Supabase.</Aviso>
  return (
    <div className="stack">
      <div className="card stack">
        <div><h2 style={{ margin: 0 }}>Incluir férias ou ausência</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>Os dias do período ficam indisponíveis para a pessoa: não contam na duração das TPEs (o prazo é empurrado), aparecem sombreados no cronograma e são pulados na reprogramação da sequência.</p></div>
        <div className="grid4">
          <Campo rotulo="Projetista"><select value={nf.recurso_id} onChange={(e) => setNf({ ...nf, recurso_id: e.target.value })}><option value="">Escolha…</option>{recursos.filter((r) => r.ativo).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}</select></Campo>
          <Campo rotulo="Tipo"><select value={nf.tipo} onChange={(e) => setNf({ ...nf, tipo: e.target.value })}>{Object.entries(ROTULO_AUSENCIA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Campo>
          <Campo rotulo="Início"><input type="date" value={nf.inicio} onChange={(e) => setNf({ ...nf, inicio: e.target.value, fim: nf.fim && nf.fim >= e.target.value ? nf.fim : e.target.value })} /></Campo>
          <Campo rotulo="Fim (último dia fora)"><input type="date" value={nf.fim} min={nf.inicio || undefined} onChange={(e) => setNf({ ...nf, fim: e.target.value })} /></Campo>
        </div>
        <Campo rotulo="Observação (opcional)"><input value={nf.observacao} maxLength={200} placeholder="Ex.: férias coletivas de fim de ano" onChange={(e) => setNf({ ...nf, observacao: e.target.value })} /></Campo>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <span className="small muted">{uteis > 0 ? `${uteis} dia(s) útil(eis) fora no período.` : ''}</span>
          <button className="btn" disabled={!!erro} onClick={incluir} title={erro ?? ''}><Icone n="mais" /> Incluir</button>
        </div>
        {afetadasNovo.length > 0 && <Aviso tipo="atencao">{nome(nf.recurso_id)} tem TPE(s) planejada(s) nesse período ({afetadasNovo.map((t: any) => t.codigo).join(', ')}). Depois de incluir as férias, abra <strong>Sequência por projetista</strong> e mude a ordem (ou use subir/descer) para reprogramar as datas pulando as férias.</Aviso>}
      </div>
      <div className="card">
        <h2>Próximas e em andamento</h2>
        {!lista ? <p className="muted small">Carregando…</p> : proximas.length === 0 ? <p className="muted small">Nenhuma férias ou ausência programada.</p> : (
          <table className="tabela"><thead><tr><th>Projetista</th><th>Tipo</th><th>Período</th><th className="num">Dias úteis</th><th>Observação</th><th></th></tr></thead><tbody>{proximas.map(linha)}</tbody></table>)}
        {passadas.length > 0 && <details style={{ marginTop: 12 }}><summary className="small muted" style={{ cursor: 'pointer' }}>Anteriores ({passadas.length})</summary>
          <table className="tabela"><tbody>{passadas.map(linha)}</tbody></table></details>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- jornadas de 42 h (a partir de 16/12/2026) e 44 h (até 15/12/2026)
/** Data em que a jornada passa de 44 h para 42 h semanais. */
const NOVA_JORNADA_DESDE = '2026-12-16'
const ULTIMO_DIA_44H = '2026-12-15'
const somaHora = (hhmm: string, min: number) => { const [h, m] = hhmm.split(':').map(Number); const t = h * 60 + m + min; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
const iniciosDe = (r: any): string[] => (r.jornada_flexivel && (r.inicios_flexiveis ?? []).length ? (r.inicios_flexiveis as string[]).map((x) => String(x).slice(0, 5)) : [String(r.inicio_padrao ?? '07:00').slice(0, 5)])
const historico = (custos: any[], rid: number) => custos.filter((c) => c.recurso_id === rid).map((c) => `${reais(c.valor)} desde ${c.vigente_desde === '2000-01-01' ? 'o início' : dataBR(c.vigente_desde)}`).join(' · ')
/** Duração da jornada (com almoço) e almoço, em minutos, numa linha de parametros. */
const jornadaDe = (p: any, padraoSQ: number, padraoSex: number) => ({
  sq: p ? minutosIntervalo(p.jornada_seg_qui, padraoSQ) : padraoSQ, sex: p ? minutosIntervalo(p.jornada_sex, padraoSex) : padraoSex,
  almoco: minutosIntervalo(p?.almoco_fim ?? '13:00') - minutosIntervalo(p?.almoco_inicio ?? '12:00'),
})

/** Jornada atual (42 h): é aqui que se editam início padrão, horário flexível, situação e custos. */
function NovaJornada({ recursos, custos, params, exec, confirmar, avisar, semFlex, novoCusto }: { recursos: any[]; custos: any[]; params: any[]; exec: (p: PromiseLike<{ error: any }>, ok: string) => Promise<void>; confirmar: any; avisar: any; semFlex: boolean; novoCusto: (r: any) => void }) {
  const D = NOVA_JORNADA_DESDE
  const vig = params.find((p) => p.vigente_desde === D)
  const anterior = params.find((p) => p.vigente_desde < D)
  const j = jornadaDe(vig, 570, 540)
  const semana = ((j.sq - j.almoco) * 4 + (j.sex - j.almoco)) / 60
  const custoAntes = (rid: number) => custos.filter((c) => c.recurso_id === rid && c.vigente_desde < D)[0]
  const custoNovo = (rid: number) => custos.find((c) => c.recurso_id === rid && c.vigente_desde === D)
  const horario = (ini: string) => `seg–qui ${ini}–${somaHora(ini, j.sq)} · sex ${ini}–${somaHora(ini, j.sex)}`
  async function criarVigencia() {
    if (!anterior) return avisar('erro', 'Não há parâmetros anteriores para copiar.')
    if (!(await confirmar('Jornada de 42 h', <>Gravar a jornada a partir de <strong>{dataBR(D)}</strong>: seg–qui 9h30 e sexta 9 h (com 1 h de almoço) = 42 h por semana? Os apontamentos até {dataBR(ULTIMO_DIA_44H)} continuam com a jornada de 44 h.</>))) return
    const { id, criado_em, ...r } = anterior; void id; void criado_em
    await exec(supabase.from('parametros').insert({ ...r, vigente_desde: D, jornada_seg_qui: '09:30', jornada_sex: '09:00' }), 'Jornada de 42 h gravada a partir de 16/12/2026.')
  }
  const textoValor = (c: any) => (c ? String(c.valor).replace('.', ',') : '')
  async function gravar(r: any, texto: string, campo: HTMLInputElement) {
    const atual = custoNovo(r.id)
    if (!texto.trim()) { campo.value = textoValor(atual); return }
    const valor = Number(texto.replace(/\./g, '').replace(',', '.'))
    if (!(valor > 0)) { avisar('erro', 'Valor inválido.'); campo.value = textoValor(atual); return }
    if (atual && Number(atual.valor) === valor) return
    if (!(await confirmar('Novo custo H/H', <>Registrar <strong>{reais(valor)}</strong>/h para {r.nome} a partir de {dataBR(D)}? Os custos até {dataBR(ULTIMO_DIA_44H)} não mudam.</>))) { campo.value = textoValor(atual); return }
    await exec(supabase.from('custos_hh').upsert({ recurso_id: r.id, valor, vigente_desde: D }, { onConflict: 'recurso_id,vigente_desde' }), `Custo de ${r.nome} a partir de ${dataBR(D)} registrado.`)
  }
  const faltam = recursos.filter((r) => r.ativo && !custoNovo(r.id)).length
  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>Jornada de 42 h semanais · a partir de {dataBR(D)}</h2>
        {vig ? <span className="badge verde">jornada gravada · {semana.toLocaleString('pt-BR')} h/semana</span> : <button className="btn" onClick={criarVigencia}>Gravar jornada de 42 h a partir de {dataBR(D)}</button>}
      </div>
      {!vig && <Aviso tipo="atencao">A jornada de 42 h ainda não está gravada nos parâmetros. Até gravar, os apontamentos a partir de {dataBR(D)} seguem a jornada de 44 h (seg–qui 10 h, sexta 9 h, com almoço).</Aviso>}
      {semFlex && <Aviso tipo="atencao">A opção de <strong>horário flexível</strong> precisa da migração <code>20261122000006_jornada_flexivel.sql</code> aplicada no Supabase (SQL Editor). Até lá, a coluna fica desativada.</Aviso>}
      <p className="muted small" style={{ margin: 0 }}>Seg–qui 07:00–16:30 e sexta 07:00–16:00 (quem começa às 08:00: seg–qui 08:00–17:30 e sexta 08:00–17:00), com 1 h de almoço: 8,5 h × 4 + 8 h = <strong>42 h</strong> (8,4 h por dia útil). As alterações de início, horário flexível, situação e custo são feitas aqui.</p>
      <div className="rolagem"><table className="tabela"><thead><tr><th>Projetista</th><th>Início padrão</th><th title="O projetista informa, a cada dia, se começou a jornada em um dos horários permitidos">Horário flexível</th><th>Horário a partir de {dataBR(D)}</th><th className="num">Custo H/H até {dataBR(ULTIMO_DIA_44H)}</th><th className="num">Custo H/H a partir de {dataBR(D)}</th><th className="num">Variação</th><th>Histórico de custos</th><th>Ativo</th><th></th></tr></thead>
        <tbody>{recursos.map((r) => {
          const ant = custoAntes(r.id), nv = custoNovo(r.id)
          return (
            <tr key={r.id} style={r.ativo ? undefined : { opacity: 0.6 }}><td><strong>{r.nome}</strong></td>
              <td><input type="time" defaultValue={String(r.inicio_padrao).slice(0, 5)} style={{ maxWidth: 120 }} onBlur={(e) => e.target.value !== String(r.inicio_padrao).slice(0, 5) && exec(supabase.from('recursos').update({ inicio_padrao: e.target.value }).eq('id', r.id), 'Início padrão atualizado.')} aria-label={`Início padrão de ${r.nome}`} /></td>
              <td style={{ minWidth: 190 }}>
                <label className="row small" style={{ gap: 6, fontWeight: 600 }}>
                  <input type="checkbox" style={{ width: 16, minHeight: 0 }} disabled={semFlex} checked={!!r.jornada_flexivel}
                    onChange={(e) => exec(supabase.from('recursos').update({ jornada_flexivel: e.target.checked }).eq('id', r.id), e.target.checked ? `${r.nome} passa a informar a jornada de cada dia.` : 'Horário flexível desativado.')} aria-label={`Horário flexível de ${r.nome}`} />
                  {r.jornada_flexivel ? 'Ativo' : 'Não'}
                </label>
                {r.jornada_flexivel && (
                  <input className="small" style={{ marginTop: 6, maxWidth: 170, minHeight: 32, padding: '4px 8px' }} defaultValue={(r.inicios_flexiveis ?? []).map((x: string) => String(x).slice(0, 5)).join(', ')}
                    aria-label="Horários de início permitidos" title="Horários em que a jornada pode começar, separados por vírgula"
                    onBlur={(e) => {
                      const hs = [...new Set(e.target.value.split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean).map((x) => (/^\d{1,2}$/.test(x) ? `${x.padStart(2, '0')}:00` : x)))].sort()
                      if (!hs.length || hs.some((x) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(x) || x < '05:00' || x > '12:00')) return avisar('erro', 'Use horários entre 05:00 e 12:00, separados por vírgula (ex.: 07:00, 08:00).')
                      if (hs.join(',') !== (r.inicios_flexiveis ?? []).map((x: string) => String(x).slice(0, 5)).join(',')) exec(supabase.from('recursos').update({ inicios_flexiveis: hs }).eq('id', r.id), 'Horários de início atualizados.')
                    }} />)}
              </td>
              <td className="small sem-quebra">{iniciosDe(r).map((i) => <div key={i}>{horario(i)}</div>)}</td>
              <td className="num">{ant ? reais(ant.valor) : <span className="muted">—</span>}</td>
              <td className="num"><input key={nv?.valor ?? 'vazio'} defaultValue={textoValor(nv)} placeholder="R$/h" inputMode="decimal" style={{ maxWidth: 110, textAlign: 'right' }}
                aria-label={`Custo H/H de ${r.nome} a partir de ${dataBR(D)}`} onBlur={(e) => gravar(r, e.target.value, e.target)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></td>
              <td className="num small">{ant && nv ? `${Number(nv.valor) >= Number(ant.valor) ? '+' : ''}${((Number(nv.valor) / Number(ant.valor) - 1) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : '—'}</td>
              <td className="small">{historico(custos, r.id)}</td>
              <td><input type="checkbox" style={{ width: 16, minHeight: 0 }} checked={r.ativo} onChange={(e) => exec(supabase.from('recursos').update({ ativo: e.target.checked }).eq('id', r.id), 'Situação atualizada.')} aria-label={`${r.nome} ativo`} /></td>
              <td><button className="btn sec pequeno" title="Registrar um custo com outra data de vigência" onClick={() => novoCusto(r)}>Outra data</button></td></tr>)
        })}</tbody></table></div>
      <p className="muted small" style={{ margin: 0 }}>{faltam ? <><strong>{faltam}</strong> projetista(s) ativo(s) ainda sem custo a partir de {dataBR(D)}: sem ele, o custo da última vigência continua sendo usado.</> : 'Todos os projetistas ativos têm custo para a nova jornada.'} Digite o valor e saia do campo para gravar. “Outra data” registra um custo com vigência diferente (ex.: reajuste futuro).</p>
      <p className="muted small" style={{ margin: 0 }}><strong>Início padrão:</strong> hora em que a jornada começa (07:00 para a maioria; 08:00 para quem trabalha 08:00–17:30). Se houver lançamento no dia começando até o “início antecipado”, a jornada começa nele. <strong>Horário flexível:</strong> o projetista marca, ao registrar a atividade, em que horário começou a jornada daquele dia, e a hora extra é calculada a partir dele.</p>
    </div>
  )
}

/** Jornada anterior (44 h, até 15/12/2026): só consulta, para conferir o que valeu nos registros antigos. */
function Jornada44({ recursos, custos, params }: { recursos: any[]; custos: any[]; params: any[] }) {
  const p = params.find((x) => x.vigente_desde < NOVA_JORNADA_DESDE)
  const j = jornadaDe(p, 600, 540)
  const horario = (ini: string) => `seg–qui ${ini}–${somaHora(ini, j.sq)} · sex ${ini}–${somaHora(ini, j.sex)}`
  const custoAte = (rid: number) => custos.filter((c) => c.recurso_id === rid && c.vigente_desde <= ULTIMO_DIA_44H)[0]
  return (
    <div className="card stack">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>Jornada de 44 h semanais · até {dataBR(ULTIMO_DIA_44H)}</h2>
        <span className="badge">somente consulta</span>
      </div>
      <p className="muted small" style={{ margin: 0 }}>Seg–qui 07:00–17:00 e sexta 07:00–16:00 (quem começa às 08:00: seg–qui 08:00–18:00 e sexta 08:00–17:00), com 1 h de almoço: 9 h × 4 + 8 h = 44 h (8,8 h por dia útil). Vale para todos os apontamentos até {dataBR(ULTIMO_DIA_44H)}, que mantêm os custos já registrados.</p>
      <div className="rolagem"><table className="tabela"><thead><tr><th>Projetista</th><th>Horário até {dataBR(ULTIMO_DIA_44H)}</th><th className="num">Custo H/H vigente em {dataBR(ULTIMO_DIA_44H)}</th><th>Histórico de custos</th><th>Situação</th></tr></thead>
        <tbody>{recursos.map((r) => (
          <tr key={r.id}><td>{r.nome}</td>
            <td className="small sem-quebra">{iniciosDe(r).map((i) => <div key={i}>{horario(i)}</div>)}</td>
            <td className="num">{custoAte(r.id) ? reais(custoAte(r.id).valor) : <span className="badge vermelho">sem custo</span>}</td>
            <td className="small">{historico(custos, r.id)}</td>
            <td>{r.ativo ? <span className="badge verde">ativo</span> : <span className="badge">inativo</span>}</td></tr>))}</tbody></table></div>
    </div>
  )
}
