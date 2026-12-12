import { useEffect, useMemo, useRef, useState } from 'react'
import { dataBR, diasEntre, hm, hojeISO, osBR, somaDias } from '../lib/formato'
import { clarear, ROTULO_AUSENCIA, type Ausencia } from '../lib/agenda'
import { Icone } from './ui'
import { CartaoTpe, situacaoTpe, useDica } from './Dica'
import type { EntradaCal } from './Calendario'

/**
 * Execução do mês: o que cada projetista realmente fez, dia a dia, pelos apontamentos.
 * Uma linha por TPE em escada (pela ordem em que foi feita); cada dia com horas é um quadradinho.
 * Setas em ângulo reto ligam a TPE original à reabertura (.1, .2…). Não é o cronograma (planejado).
 */
interface Props {
  entradas: EntradaCal[]
  mes: string // 'AAAA-MM'
  tpes: any[]
  recursos: any[]           // só os visíveis, na ordem da legenda
  cor: Map<string, string>  // id do recurso → cor
  naoUteis: Set<string>     // fins de semana são calculados; aqui feriados/dias sem expediente
  ausencias?: Ausencia[]
  aoMudarMes?: (mes: string) => void
  /** O.S. escolhida na lista: o gráfico mostra só os apontamentos dela */
  filtroOS?: number | null
  aoFiltrarOS?: (os: number | null) => void
  /** Período livre (ex.: do início ao fim de uma O.S.) no lugar do mês: o gráfico se ajusta à largura. */
  periodo?: { ini: string; fim: string }
  titulo?: string
  /** Esconde a lista de O.S. trabalhadas (ex.: quando o gráfico já é de uma só O.S.) */
  semListaOS?: boolean
  /** Marcos verticais (ex.: início e prazo final da O.S.) */
  marcos?: { dia: string; rot: string; cor?: string }[]
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']
const moverMes = (mes: string, d: number) => { const [a, m] = mes.split('-').map(Number); const t = new Date(Date.UTC(a, m - 1 + d, 1)); return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}` }

const SEM = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
const ROT = 270, H_CAB = 46, H_PISTA = 32, H_LIN = 26, TAM = 16
interface Linha { cod: string; rec: string; nome: string; dias: { dia: string; h: number; he: number; txt: string[] }[]; ini: number; fim: number; h: number; he: number; y: number; t: any }

export function FaixaFiltroOS({ os, cliente, limpar }: { os: number; cliente?: string; limpar: () => void }) {
  return (
    <div className="filtro-os" role="status">
      <span>Mostrando só os apontamentos da <strong>O.S. {osBR(os)}</strong>{cliente ? ` · ${cliente}` : ''}</span>
      <button type="button" className="btn fantasma pequeno" onClick={limpar}>Mostrar todas</button>
    </div>)
}

export default function ExecucaoMes({ entradas, mes, tpes, recursos, cor, naoUteis, ausencias = [], aoMudarMes, filtroOS = null, aoFiltrarOS, periodo, titulo, semListaOS, marcos = [] }: Props) {
  const dica = useDica()
  // a largura de cada dia acompanha o espaço disponível (sem rolagem quando cabe)
  const caixa = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(1100)
  useEffect(() => {
    const el = caixa.current; if (!el) return
    const ro = new ResizeObserver(() => setLargura(el.clientWidth))
    ro.observe(el); setLargura(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  const [ano, m] = mes.split('-').map(Number)
  // dias numerados a partir de 1 desde o início do período (mês ou período livre)
  const INI = periodo ? periodo.ini : `${mes}-01`
  const FIM = periodo ? periodo.fim : `${mes}-${String(new Date(Date.UTC(ano, m, 0)).getUTCDate()).padStart(2, '0')}`
  const nDias = diasEntre(INI, FIM) + 1
  const DX = Math.max(periodo ? 6 : 22, Math.min(46, (largura - ROT - 14) / nDias))
  const Q = Math.max(4, Math.min(TAM, DX - 4)) // quadradinho
  const hoje = hojeISO()
  const diaIso = (d: number) => somaDias(INI, d - 1)
  const idx = (dia: string) => diasEntre(INI, String(dia).slice(0, 10)) + 1
  const dow = (d: number) => new Date(`${diaIso(d)}T12:00:00Z`).getUTCDay()
  const noPeriodo = (dia: string) => { const x = String(dia).slice(0, 10); return x >= INI && x <= FIM }
  const quando = periodo ? 'no período' : 'no mês'
  const folga = (d: number) => dow(d) === 0 || dow(d) === 6 || naoUteis.has(diaIso(d))
  const porId = useMemo(() => new Map(tpes.map((t: any) => [t.id, t])), [tpes])
  const porCodigo = useMemo(() => new Map(tpes.map((t: any) => [t.codigo, t])), [tpes])

  const feriasMes = useMemo(() => {
    const ini = INI, fim = FIM
    const r = new Map<string, { a: number; b: number; tipo: string }[]>()
    for (const x of ausencias) {
      const a = String(x.inicio).slice(0, 10), b = String(x.fim).slice(0, 10)
      if (b < ini || a > fim) continue
      const id = String(x.recurso_id)
      r.set(id, [...(r.get(id) ?? []), { a: a < ini ? 1 : idx(a), b: b > fim ? nDias : idx(b), tipo: x.tipo ?? 'FERIAS' }])
    }
    return r
  }, [ausencias, INI, FIM, nDias]) // eslint-disable-line react-hooks/exhaustive-deps

  const { faixas, altura, posicoes, osMes, total } = useMemo(() => {
    const doMesTodas = entradas.filter((e) => noPeriodo(e.dia))
    const osDe = (e: EntradaCal) => { const t = porId.get(e.tpe_id) ?? porCodigo.get(e.tpe_codigo); return t?.os != null ? Number(t.os) : null }
    const doMes = filtroOS == null ? doMesTodas : doMesTodas.filter((e) => osDe(e) === filtroOS)
    const visiveis = new Set(recursos.map((r: any) => String(r.id)))
    let y = H_CAB
    const posicoes = new Map<string, { xIni: number; xFim: number; y: number; l: Linha }>()
    const comApont = new Set(doMes.map((e) => String(e.recurso_id)))
    const faixas = recursos.filter((r: any) => filtroOS == null || comApont.has(String(r.id))).map((r: any) => {
      const id = String(r.id)
      const porTpe = new Map<string, Linha>()
      for (const e of doMes) {
        if (String(e.recurso_id) !== id) continue
        const d = idx(e.dia)
        const t = porId.get(e.tpe_id) ?? porCodigo.get(e.tpe_codigo) ?? { codigo: e.tpe_codigo, grupo: e.grupo }
        const l: Linha = porTpe.get(e.tpe_codigo) ?? { cod: e.tpe_codigo, rec: id, nome: r.nome, dias: [], ini: d, fim: d, h: 0, he: 0, y: 0, t }
        const dd = l.dias.find((x) => x.dia === String(e.dia).slice(0, 10))
        if (dd) { dd.h += Number(e.horas_totais); dd.he += Number(e.horas_extras); if (e.descricao) dd.txt.push(e.descricao) }
        else l.dias.push({ dia: String(e.dia).slice(0, 10), h: Number(e.horas_totais), he: Number(e.horas_extras), txt: e.descricao ? [e.descricao] : [] })
        l.ini = Math.min(l.ini, d); l.fim = Math.max(l.fim, d); l.h += Number(e.horas_totais); l.he += Number(e.horas_extras)
        porTpe.set(e.tpe_codigo, l)
      }
      const linhas = [...porTpe.values()].sort((a, b) => a.ini - b.ini || a.fim - b.fim || a.cod.localeCompare(b.cod))
      for (const l of linhas) l.dias.sort((a, b) => a.dia.localeCompare(b.dia))
      const f = { id, nome: r.nome as string, cor: cor.get(id) ?? '#6b7079', y, linhas, fimY: 0 }
      y += H_PISTA
      for (const l of linhas) { l.y = y; y += H_LIN; posicoes.set(l.cod, { xIni: X(l.ini) + (DX - Q) / 2, xFim: X(l.fim) + (DX + Q) / 2, y: l.y + H_LIN / 2, l }) }
      y += 6; f.fimY = y
      return f
    })
    // O.S. trabalhadas no mês (só projetistas visíveis)
    const porOS = new Map<number, { os: number; cliente: string; h: number; he: number; ini: string; fim: string; tpes: Set<string>; proj: Map<string, number> }>()
    for (const e of doMesTodas) {
      if (!visiveis.has(String(e.recurso_id))) continue
      const t = porId.get(e.tpe_id) ?? porCodigo.get(e.tpe_codigo)
      if (t?.os == null) continue
      const x = porOS.get(t.os) ?? { os: t.os, cliente: t.cliente ?? '', h: 0, he: 0, ini: '9999', fim: '0000', tpes: new Set(), proj: new Map() }
      const dia = String(e.dia).slice(0, 10)
      x.h += Number(e.horas_totais); x.he += Number(e.horas_extras); x.ini = dia < x.ini ? dia : x.ini; x.fim = dia > x.fim ? dia : x.fim
      x.tpes.add(e.tpe_codigo); x.proj.set(String(e.recurso_id), (x.proj.get(String(e.recurso_id)) ?? 0) + Number(e.horas_totais))
      porOS.set(t.os, x)
    }
    const osMes = [...porOS.values()].sort((a, b) => b.h - a.h)
    return { faixas, altura: y + 4, posicoes, osMes, total: osMes.reduce((s, x) => s + x.h, 0) }
  }, [entradas, INI, FIM, recursos, cor, porId, porCodigo, DX, filtroOS]) // eslint-disable-line react-hooks/exhaustive-deps

  function X(d: number) { return ROT + (d - 1) * DX }
  const W = ROT + nDias * DX + 12
  const temFerias = faixas.some((f) => feriasMes.has(f.id))
  const ddmm = (d: number) => dataBR(diaIso(d)).slice(0, 5)
  const nomeDe = (id: string) => recursos.find((r: any) => String(r.id) === id)?.nome ?? '—'
  const temDados = faixas.some((f) => f.linhas.length) || temFerias

  const cartao = (l: Linha, f: { cor: string; nome: string }, alvo?: string) => {
    const mm = l.cod.match(/^(TPE-\d+)\.(\d+)$/)
    const orig = mm && mm[2] !== '0' ? posicoes.get(`${mm[1]}.${Number(mm[2]) - 1}`)?.l : null
    const corridos = l.fim - l.ini + 1
    return (
      <CartaoTpe t={{ ...l.t, codigo: l.cod }} cor={f.cor} projetista={f.nome} situacao={l.t?.status ? situacaoTpe(l.t) : null}
        numeros={[
          { rot: `Período ${quando}`, val: `${ddmm(l.ini)}${l.fim !== l.ini ? ` – ${ddmm(l.fim)}` : ''}` },
          { rot: 'Dias com horas', val: `${l.dias.length} de ${corridos}` },
          { rot: `Horas ${quando}`, val: hm(l.h), sub: l.he > 0.0001 ? <span className="ind-he">{hm(l.he)} extra</span> : undefined },
        ]}
        extra={orig ? <div className="cd-reab">↳ Reabertura de {orig.cod} ({orig.nome.split(' ')[0]}, até {ddmm(orig.fim)})</div> : null}
        dias={l.dias.map((a) => ({ dia: a.dia, horas: a.h, extras: a.he, texto: a.txt.join('; '), ativo: a.dia === alvo }))} />)
  }

  return (
    <div className="execucao">
      {dica.elemento}
      <div className="ex-topo">
        {titulo !== '' && <h2 style={{ margin: 0 }}>{titulo ?? 'Execução do mês'}</h2>}
        {aoMudarMes && (
          <div className="ex-mes" role="group" aria-label="Trocar de mês">
            <button type="button" className="btn fantasma pequeno" onClick={() => aoMudarMes(moverMes(mes, -1))} aria-label="Mês anterior"><span style={{ transform: 'rotate(-90deg)', display: 'inline-flex' }}><Icone n="cima" /></span></button>
            <strong>{MESES[m - 1]} de {ano}</strong>
            <button type="button" className="btn fantasma pequeno" onClick={() => aoMudarMes(moverMes(mes, 1))} aria-label="Próximo mês"><span style={{ transform: 'rotate(90deg)', display: 'inline-flex' }}><Icone n="cima" /></span></button>
          </div>)}
        <span className="muted small nao-imprimir" style={{ marginLeft: titulo === '' ? 0 : 'auto' }}>O que cada projetista realmente fez, pelos apontamentos (não é o cronograma planejado). Passe o mouse para ver os detalhes.</span>
      </div>
      <div className="legenda-exec small muted">
        <span><i className="q" />dia com horas (mais escuro = mais horas)</span>
        <span><i className="he" />teve hora extra</span>
        <span><i className="reab" />reabertura vinda da TPE original</span>
        <span><span className="selo-prazo ok">✓</span>concluída no prazo</span>
        <span><span className="selo-prazo antes">−2d</span>concluída antes</span>
        <span><span className="selo-prazo atraso">+3d</span>concluída com atraso</span>
        <span><span className="selo-prazo atraso">!</span>em aberto e atrasada</span>
        <span><i className="fer" />férias / ausência (na cor do projetista)</span>
      </div>
      {filtroOS != null && aoFiltrarOS && <FaixaFiltroOS os={filtroOS} cliente={osMes.find((x) => x.os === filtroOS)?.cliente} limpar={() => aoFiltrarOS(null)} />}
      <div className="ex-layout">
      <div ref={caixa} className="ex-grafico">
      {!temDados ? <p className="muted small">Nenhum apontamento {periodo ? 'neste período' : 'neste mês'} para os projetistas visíveis.</p> : (
        <div className="ex-svg">
          <svg width={W} height={altura} viewBox={`0 0 ${W} ${altura}`} role="img" aria-label={`${titulo ?? 'Execução do mês'} por projetista`}>
            <defs>
              <pattern id="ex-folga" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="rgba(72,74,78,.04)" /><rect width="2.5" height="6" fill="rgba(72,74,78,.11)" /></pattern>
              {faixas.filter((f) => feriasMes.has(f.id)).map((f) => (
                <pattern key={f.id} id={`ex-fer-${f.id}`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="8" height="8" fill={clarear(f.cor, 0.86)} /><rect width="3" height="8" fill={clarear(f.cor, 0.62)} /></pattern>))}
              <marker id="ex-seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#b42318" /></marker>
            </defs>
            <text x={14} y={30} fontSize={12} fontWeight={600} fill="#6b7079">Projetista · TPE · O.S.</text>
            {Array.from({ length: nDias }, (_, i) => i + 1).map((d) => (
              <g key={d}>
                {folga(d) && <rect x={X(d)} y={H_CAB} width={DX} height={altura - H_CAB} fill="url(#ex-folga)" />}
                <line x1={X(d)} x2={X(d)} y1={H_CAB - 6} y2={altura} stroke="#f0f1f4" />
                {DX >= 16 ? <>
                  <text x={X(d) + DX / 2} y={17} textAnchor="middle" fontSize={10} fill="#8a9099">{periodo && (d === 1 || diaIso(d).endsWith('-01')) ? MESES[Number(diaIso(d).slice(5, 7)) - 1].slice(0, 3).toLowerCase() : SEM[dow(d)]}</text>
                  <text x={X(d) + DX / 2} y={34} textAnchor="middle" fontSize={12} fontWeight={diaIso(d) === hoje ? 700 : 500} fill={folga(d) ? '#8a9099' : '#24272b'}>{Number(diaIso(d).slice(8, 10))}</text>
                </> : <>
                  {(d === 1 || diaIso(d).endsWith('-01')) && <text x={X(d) + 2} y={17} fontSize={11} fontWeight={700} fill="#24272b">{MESES[Number(diaIso(d).slice(5, 7)) - 1].slice(0, 3).toLowerCase()}/{diaIso(d).slice(2, 4)}</text>}
                  {dow(d) === 1 && <text x={X(d) + 1} y={34} fontSize={9.5} fill="#8a9099">{Number(diaIso(d).slice(8, 10))}</text>}
                </>}
                {periodo && diaIso(d).endsWith('-01') && d > 1 && <line x1={X(d)} x2={X(d)} y1={0} y2={altura} stroke="#c9ced6" strokeWidth={1.2} />}
              </g>))}
            <line x1={0} x2={W} y1={H_CAB} y2={H_CAB} stroke="#dfe2e7" />
            <line x1={ROT} x2={ROT} y1={0} y2={altura} stroke="#dfe2e7" />
            {faixas.map((f) => (
              <g key={f.id}>
                <rect x={0} y={f.y} width={W} height={H_PISTA} fill={clarear(f.cor, 0.9)} />
                {(feriasMes.get(f.id) ?? []).map((v, k) => (
                  <g key={k} onMouseMove={(e) => dica.mostrar(e, <div className="cd-cab" style={{ borderLeftColor: f.cor }}><div className="cd-cod">{ROTULO_AUSENCIA[v.tipo] ?? 'Ausência'} · {f.nome}</div><div className="muted">{ddmm(v.a)}{v.b !== v.a ? ` a ${ddmm(v.b)}` : ''} · {v.b - v.a + 1} dia(s) corrido(s) neste mês</div></div>)} onMouseLeave={dica.esconder}>
                    <rect x={X(v.a)} y={f.y} width={(v.b - v.a + 1) * DX} height={f.fimY - f.y - 6} fill={`url(#ex-fer-${f.id})`} stroke={clarear(f.cor, 0.4)} strokeDasharray="4 3" />
                    <text x={X(v.a) + ((v.b - v.a + 1) * DX) / 2} y={f.y + 20} textAnchor="middle" fontSize={11} fontWeight={700} fill={f.cor}>{(v.b - v.a + 1) * DX > 60 ? (ROTULO_AUSENCIA[v.tipo] ?? 'Ausência') : ''}</text>
                  </g>))}
                <rect x={0} y={f.y} width={4} height={f.fimY - f.y} fill={f.cor} />
                <circle cx={18} cy={f.y + H_PISTA / 2} r={5} fill={f.cor} />
                <text x={30} y={f.y + 20} fontSize={13} fontWeight={700} fill="#24272b">{f.nome}</text>
                <text x={ROT + 8} y={f.y + 20} fontSize={11} fill="#6b7079">{f.linhas.length ? `${f.linhas.length} TPE(s) · ${hm(f.linhas.reduce((s, l) => s + l.h, 0))} ${quando}` : `sem apontamentos ${quando}`}{feriasMes.has(f.id) ? ` · férias ${feriasMes.get(f.id)!.map((v) => v.a === v.b ? ddmm(v.a) : `${ddmm(v.a)}–${ddmm(v.b)}`).join(', ')}` : ''}</text>
                {f.linhas.map((l) => {
                  const cy = l.y + H_LIN / 2
                  const sit = l.t?.status ? situacaoTpe(l.t) : null
                  const selo = sit && (l.t.status === 'FINALIZADA' ? (sit.cls === 'ok' ? '✓' : sit.cls === 'antes' ? `${sit.dias}d` : sit.cls === 'atraso' ? `+${sit.dias}d` : null) : sit.cls === 'atraso' ? '!' : null)
                  const xs = X(l.fim) + (DX + Q) / 2 + 6
                  return (
                    <g key={l.cod} className="ex-linha" onMouseMove={(e) => dica.mostrar(e, cartao(l, f, (e.target as SVGElement).getAttribute?.('data-dia') ?? undefined))} onMouseLeave={dica.esconder}>
                      <rect className="ex-fundo" x={4} y={l.y} width={W - 4} height={H_LIN} fill="transparent" />
                      <text x={14} y={l.y + 17} fontSize={11.5} fontWeight={700} fill="#24272b">{l.cod}</text>
                      {l.t?.os != null && <g><rect x={94} y={l.y + 5} width={74} height={16} rx={8} fill="#fff" stroke="#8a9099" strokeDasharray="3 2" />
                        <text x={131} y={l.y + 16.5} textAnchor="middle" fontSize={10} fontWeight={600} fill="#6b7079">OS {osBR(l.t.os)}</text></g>}
                      <text x={ROT - 8} y={l.y + 17} textAnchor="end" fontSize={11} fontWeight={600} fill="#24272b">{hm(l.h)}</text>
                      <line x1={X(l.ini) + DX / 2} x2={X(l.fim) + DX / 2} y1={cy} y2={cy} stroke={f.cor} strokeWidth={2} strokeOpacity={0.45} />
                      {l.dias.map((a) => {
                        const d = idx(a.dia)
                        return (
                          <g key={a.dia}>
                            <rect data-dia={a.dia} x={X(d) + (DX - Q) / 2} y={cy - Q / 2} width={Q} height={Q} rx={Math.min(4, Q / 3)} fill={f.cor} fillOpacity={0.45 + Math.min(1, a.h / 9) * 0.55} stroke="#fff" strokeWidth={1.5} />
                            {a.he > 0.0001 && <circle cx={X(d) + (DX + Q) / 2 - 2} cy={cy - Q / 2 + 2} r={Q >= 10 ? 3 : 2} fill="#a15c07" stroke="#fff" strokeWidth={1} />}
                          </g>)
                      })}
                      {selo && sit && <g><rect x={xs} y={cy - 8} width={selo.length * 6.4 + 10} height={16} rx={8} className={`ex-selo ${sit.cls}`} />
                        <text x={xs + (selo.length * 6.4 + 10) / 2} y={cy + 3.5} textAnchor="middle" fontSize={9.5} fontWeight={700} className={`ex-selo-txt ${sit.cls}`}>{selo}</text></g>}
                    </g>)
                })}
              </g>))}
            {[...posicoes].map(([cod, b]) => {
              const mm = cod.match(/^(TPE-\d+)\.(\d+)$/); if (!mm || mm[2] === '0') return null
              const a = posicoes.get(`${mm[1]}.${Number(mm[2]) - 1}`); if (!a) return null
              const xv = Math.min(a.xFim + 10, b.xIni - 10), ly = (a.y + b.y) / 2
              return (
                <g key={`r${cod}`} pointerEvents="none">
                  <path d={`M${a.xFim},${a.y} H${xv} V${b.y} H${b.xIni - 2}`} stroke="#b42318" strokeWidth={1.6} strokeDasharray="4 3" fill="none" markerEnd="url(#ex-seta)" />
                  <rect x={xv - 34} y={ly - 8} width={68} height={16} rx={8} fill="#fdecea" stroke="#f3c4bf" />
                  <text x={xv} y={ly + 4} textAnchor="middle" fontSize={9.5} fontWeight={700} fill="#b42318">reabertura .{mm[2]}</text>
                </g>)
            })}
            {marcos.filter((k) => noPeriodo(k.dia)).map((k) => (
              <g key={`mk${k.dia}${k.rot}`} pointerEvents="none">
                <line x1={X(idx(k.dia)) + DX / 2} x2={X(idx(k.dia)) + DX / 2} y1={H_CAB} y2={altura} stroke={k.cor ?? '#10334f'} strokeWidth={1.5} strokeDasharray="5 3" />
                <text x={X(idx(k.dia)) + DX / 2} y={H_CAB - 2} textAnchor="middle" fontSize={9} fontWeight={700} fill={k.cor ?? '#10334f'}>{k.rot}</text>
              </g>))}
            {noPeriodo(hoje) && <g pointerEvents="none"><rect x={X(idx(hoje)) + DX / 2 - 1} y={H_CAB} width={2.5} height={altura - H_CAB} fill="#f0b429" />
              <text x={X(idx(hoje)) + DX / 2} y={H_CAB - 2} textAnchor="middle" fontSize={9} fontWeight={700} fill="#a15c07">hoje</text></g>}
          </svg>
        </div>)}
      </div>

      {osMes.length > 0 && !semListaOS && (
        <div className="ex-os">
          <div className="row" style={{ gap: 18, alignItems: 'baseline', marginTop: 6 }}>
            <h3 style={{ margin: 0 }}>O.S. trabalhadas no mês</h3>
            <span className="small"><strong>{osMes.length}</strong> O.S.</span><span className="small"><strong>{hm(total)}</strong> apontadas</span>
            <span className="small"><strong>{new Set(osMes.flatMap((x) => [...x.tpes])).size}</strong> TPEs</span>
          </div>
          <div className="ex-os-lista" role="table" aria-label="O.S. trabalhadas no mês">
            <div className="ex-os-linha ex-os-cab" role="row">
              <span>O.S.</span><span>Cliente</span><span>Horas</span><span>Período</span><span>Horas por projetista</span><span className="num">Qtd. TPEs</span><span>TPEs apontadas</span>
            </div>
            {osMes.map((x) => {
              const partes = [...x.proj].sort((a, b) => b[1] - a[1])
              const maior = osMes[0]?.h || 1
              return (
                <div key={x.os} role="row" tabIndex={aoFiltrarOS ? 0 : undefined}
                  className={`ex-os-linha ${aoFiltrarOS ? 'clicavel' : ''} ${filtroOS === x.os ? 'ativa' : ''} ${filtroOS != null && filtroOS !== x.os ? 'apagada' : ''}`}
                  title={aoFiltrarOS ? (filtroOS === x.os ? 'Clique para mostrar todas as O.S.' : 'Clique para ver só os apontamentos desta O.S. no calendário e na Execução do mês') : undefined}
                  onClick={() => aoFiltrarOS?.(filtroOS === x.os ? null : x.os)}
                  onKeyDown={(e) => { if (aoFiltrarOS && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); aoFiltrarOS(filtroOS === x.os ? null : x.os) } }}>
                  <span><span className="ex-os-num">OS {osBR(x.os)}</span></span>
                  <span className="ex-os-cli">{x.cliente || '—'}</span>
                  <span><strong>{hm(x.h)}</strong><span className="muted small"> · {total ? Math.round((x.h / total) * 100) : 0}%</span>{x.he > 0.0001 && <div className="ind-he small">{hm(x.he)} extra</div>}</span>
                  <span className="muted small">{dataBR(x.ini).slice(0, 5)}{x.fim !== x.ini ? ` – ${dataBR(x.fim).slice(0, 5)}` : ''}</span>
                  <span className="ex-os-dist">
                    <span className="ex-os-barra" style={{ width: `${Math.max(8, (x.h / maior) * 100)}%` }} title="Comprimento proporcional às horas da O.S. no mês">
                      {partes.map(([id, h]) => <span key={id} title={`${nomeDe(id)}: ${hm(h)}`} style={{ width: `${(h / x.h) * 100}%`, background: cor.get(id) ?? '#6b7079' }} />)}
                    </span>
                    <span className="ex-os-proj">{partes.map(([id, h]) => <span key={id}><i style={{ background: cor.get(id) ?? '#6b7079' }} />{nomeDe(id).split(' ')[0]} {hm(h)}</span>)}</span>
                  </span>
                  <span className="num"><strong>{x.tpes.size}</strong></span>
                  <span className="small muted">{[...x.tpes].sort().join(', ')}</span>
                </div>)
            })}
          </div>
        </div>)}
      </div>
    </div>
  )
}
