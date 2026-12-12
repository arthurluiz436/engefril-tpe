import { useMemo, type ReactNode } from 'react'
import logoBranco from '../assets/logo-branco.png'
import { useAuth } from '../lib/auth'
import { indicadores } from '../lib/calculo'
import { feriasPorNome, paraParametros } from '../lib/dados'
import { corRecurso } from '../lib/agenda'
import { dataBR, h1, hm, int, osBR, pct, reais, reais0 } from '../lib/formato'
import { filtrarPeriodo } from './Periodo'

/**
 * Peças dos relatórios impressos (Imprimir / PDF), na identidade visual da Engefril:
 * azul-marinho #10334F, azul #0069AE, cinzas #5D6B79 / #CDD5DD / #EDF1F4 e Montserrat.
 * Tudo aqui só aparece na impressão (classe so-impressao); a tela continua igual.
 */

/** Abre a impressão com um nome de arquivo sugerido (o título da página vira o nome do PDF). */
export function imprimir(nomeArquivo: string) {
  const antes = document.title
  document.title = nomeArquivo
  const voltar = () => { document.title = antes; window.removeEventListener('afterprint', voltar) }
  window.addEventListener('afterprint', voltar)
  window.print()
}

export function CabecalhoRelatorio({ titulo, subtitulo, detalhes = [] }: { titulo: string; subtitulo?: ReactNode; detalhes?: [string, ReactNode][] }) {
  const { perfil } = useAuth()
  const agora = new Date()
  return (
    <header className="rel-cab so-impressao">
      <div className="rel-faixa">
        <img src={logoBranco} alt="Engefril" />
        <div className="rel-titulos">
          <div className="rel-sistema">Engenharia · Gestão de Projetos</div>
          <h1>{titulo}</h1>
          {subtitulo && <div className="rel-sub">{subtitulo}</div>}
        </div>
      </div>
      <div className="rel-meta">
        {detalhes.map(([k, v]) => <div key={k}><span>{k}</span><strong>{v}</strong></div>)}
        <div><span>Emitido em</span><strong>{agora.toLocaleDateString('pt-BR')} às {agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</strong></div>
        {perfil?.nome && <div><span>Por</span><strong>{perfil.nome}</strong></div>}
      </div>
    </header>
  )
}

export interface Destaque { rot: string; val: ReactNode; sub?: ReactNode; tom?: 'ok' | 'atencao' | 'alerta' | '' }
/** Quadros de números principais no topo do relatório. */
export function Destaques({ itens, titulo = 'Destaques' }: { itens: Destaque[]; titulo?: string }) {
  return (
    <section className="so-impressao rel-bloco">
      <h2 className="rel-h2">{titulo}</h2>
      <div className="rel-destaques">
        {itens.map((x) => (
          <div key={x.rot} className={`rel-destaque ${x.tom ?? ''}`}>
            <div className="rot">{x.rot}</div>
            <div className="val">{x.val}</div>
            {x.sub && <div className="sub">{x.sub}</div>}
          </div>))}
      </div>
    </section>
  )
}

/** Quadro "Como ler este relatório". */
export function NotaLeitura({ children }: { children: ReactNode }) {
  return <div className="so-impressao rel-nota"><strong>Como ler este relatório.</strong> {children}</div>
}

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const nomeMes = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1]} de ${mes.slice(0, 4)}`

/** Relatório do mês (Calendário do Supervisor): indicadores do mês, equipe e TPEs atendidas. */
export function RelatorioMes({ base, mes }: { base: any; mes: string }) {
  const { veValores } = useAuth()
  const dados = useMemo(() => {
    const [a, m] = mes.split('-').map(Number)
    const ini = `${mes}-01`, fim = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10)
    const r = filtrarPeriodo(base, { atalho: 'personalizado', ini, fim })
    const nomes = base.recursos.map((x: any) => x.nome as string)
    const k = indicadores(r.aps, r.tpes, r.os, nomes, paraParametros(r.parametros), r.feriados, { ferias: feriasPorNome(r.recursos, r.ausencias) })
    const cor = new Map<string, string>(base.recursos.map((x: any, i: number) => [x.nome as string, corRecurso(x, i)]))
    // TPEs atendidas no mês (com apontamento no mês)
    const tpePorId = new Map<number, any>(base.tpes.map((t: any) => [t.id, t]))
    const porTpe = new Map<number, { t: any; codigo: string; os: number | null; h: number; he: number; proj: Map<string, number>; ini: string; fim: string }>()
    for (const ap of r.aps) {
      const t = tpePorId.get(ap.tpe_id)
      const x = porTpe.get(ap.tpe_id) ?? { t, codigo: ap.tpe_codigo, os: t?.os ?? ap.os ?? null, h: 0, he: 0, proj: new Map(), ini: '9999', fim: '0000' }
      const d = String(ap.dia).slice(0, 10)
      x.h += Number(ap.horas_totais); x.he += Number(ap.horas_extras); x.ini = d < x.ini ? d : x.ini; x.fim = d > x.fim ? d : x.fim
      const n = ap.recurso_nome ?? '—'; x.proj.set(n, (x.proj.get(n) ?? 0) + Number(ap.horas_totais))
      porTpe.set(ap.tpe_id, x)
    }
    const tpes = [...porTpe.values()].sort((p, q) => (p.os ?? 0) - (q.os ?? 0) || p.codigo.localeCompare(q.codigo, 'pt-BR', { numeric: true }))
    const finalizadasNoMes = base.tpes.filter((t: any) => t.status === 'FINALIZADA' && t.data_fim && String(t.data_fim).slice(0, 10) >= ini && String(t.data_fim).slice(0, 10) <= fim)
    const cap = k.porRecurso.reduce((s: number, x: any) => s + x.capacidade, 0)
    const hrs = k.porRecurso.reduce((s: number, x: any) => s + x.horas, 0)
    return { ini, fim, k, cor, tpes, finalizadasNoMes, aloc: cap ? hrs / cap : 0 }
  }, [base, mes])
  const { k, cor, tpes, finalizadasNoMes, aloc } = dados
  const r = k.resumo
  const equipe = k.porRecurso.filter((x: any) => x.horas > 0 || x.capacidade > 0)
  return (
    <div className="so-impressao rel-mes">
      <CabecalhoRelatorio titulo={`Relatório do mês · ${nomeMes(mes)}`} subtitulo="O que a engenharia realizou no mês: indicadores, execução por projetista, O.S. trabalhadas e calendário de apontamentos."
        detalhes={[['Período', `${dataBR(dados.ini)} a ${dataBR(dados.fim)}`], ['Apontamentos', r.inicio ? `${dataBR(r.inicio)} a ${dataBR(r.fim)}` : 'nenhum']]} />
      <NotaLeitura>Os números vêm dos apontamentos de horas do mês. <em>Alocação</em> = horas apontadas ÷ horas disponíveis da jornada (sem férias e feriados): 100% é a equipe com a agenda cheia; acima disso houve hora extra. A <em>Execução do mês</em> mostra, dia a dia, em que TPE cada projetista trabalhou; o <em>calendário</em> no fim lista os apontamentos de cada dia.</NotaLeitura>
      <Destaques titulo="1. Indicadores do mês" itens={[
        { rot: 'Horas apontadas', val: `${h1(r.horas)} h`, sub: `${h1(r.horas_extras)} h extras (${pct(r.pct_he)})`, tom: r.pct_he >= 0.1 ? 'atencao' : '' },
        { rot: 'Alocação da equipe', val: pct(aloc), sub: 'horas ÷ capacidade', tom: aloc >= 0.85 ? 'ok' : aloc < 0.6 ? 'atencao' : '' },
        { rot: 'TPEs atendidas', val: int(tpes.length), sub: `${finalizadasNoMes.length} finalizada(s) no mês` },
        { rot: 'O.S. atendidas', val: int(r.os_atendidas), sub: `${r.os_clientes} de clientes · ${r.os_internas} internas` },
        { rot: 'Tempo médio por TPE', val: `${h1(r.tempo_medio_tpe)} h`, sub: 'revisões somadas à original' },
        { rot: 'Índice de reabertura', val: pct(r.indice_reabertura), sub: `${r.reaberturas} revisão(ões)`, tom: r.indice_reabertura >= 0.3 ? 'atencao' : '' },
        ...(veValores ? [
          { rot: 'Custo de engenharia', val: reais0(k.custos.total), sub: `${pct(k.custos.pct_extra)} em hora extra` } as Destaque,
          { rot: 'Custo médio por hora', val: reais(k.custos.por_hora), sub: 'com o adicional de H.E.' } as Destaque,
        ] : []),
      ]} />
      <section className="rel-bloco">
        <h2 className="rel-h2">2. Equipe no mês</h2>
        <table className="tabela rel-tabela"><thead><tr><th>Projetista</th><th className="num">Dias com horas</th><th className="num">Capacidade (h)</th><th className="num">Horas</th><th className="num">Alocação</th><th className="num">% H.E.</th><th className="num">h/dia</th><th className="num">TPEs</th></tr></thead>
          <tbody>{equipe.map((x: any) => (
            <tr key={x.recurso}><td><span className="rel-ponto" style={{ background: cor.get(x.recurso) ?? '#5d6b79' }} />{x.recurso}{x.dias_ferias > 0 && <span className="rel-obs"> · {x.dias_ferias} d de férias</span>}</td>
              <td className="num">{x.dias}</td><td className="num">{h1(x.capacidade)}</td><td className="num"><strong>{h1(x.horas)}</strong></td>
              <td className="num"><span className="rel-aloc"><i style={{ width: `${Math.min(100, x.alocacao * 100)}%`, background: x.alocacao >= 0.85 ? '#1f9d55' : x.alocacao >= 0.6 ? '#0069ae' : '#c27c00' }} /></span>{x.capacidade > 0 ? pct(x.alocacao) : '—'}</td>
              <td className="num">{pct(x.pct_he)}</td><td className="num">{h1(x.media_dia)}</td><td className="num">{x.tpes_atendidos}</td></tr>))}</tbody></table>
      </section>
      <section className="rel-bloco">
        <h2 className="rel-h2">3. TPEs atendidas no mês</h2>
        <table className="tabela rel-tabela"><thead><tr><th>O.S.</th><th>Cliente</th><th>TPE</th><th>Grupo › principal</th><th>Projetista(s)</th><th>Período no mês</th><th className="num">Horas</th><th>Status</th></tr></thead>
          <tbody>{tpes.map((x) => (
            <tr key={x.codigo}><td className="sem-quebra">{x.os != null ? osBR(x.os) : '—'}</td><td>{x.t?.cliente ?? ''}</td><td className="sem-quebra"><strong>{x.codigo}</strong></td>
              <td className="small">{x.t ? `${x.t.principal ?? ''} › ${x.t.grupo ?? ''}` : ''}</td>
              <td className="small">{[...x.proj].sort((p, q) => q[1] - p[1]).map(([n]) => n.split(' ')[0]).join(', ')}</td>
              <td className="small sem-quebra">{dataBR(x.ini).slice(0, 5)}{x.fim !== x.ini ? ` – ${dataBR(x.fim).slice(0, 5)}` : ''}</td>
              <td className="num">{hm(x.h)}{x.he > 0.0001 && <div className="rel-obs">{hm(x.he)} extra</div>}</td>
              <td className="small">{x.t?.status === 'FINALIZADA' && x.t?.data_fim && String(x.t.data_fim).slice(0, 7) === mes ? <strong style={{ color: '#1f9d55' }}>Finalizada em {dataBR(x.t.data_fim).slice(0, 5)}</strong> : (x.t?.status ?? '—').toLowerCase()}</td></tr>))}</tbody></table>
      </section>
      <h2 className="rel-h2 rel-antes-exec">4. Execução do mês e O.S. trabalhadas</h2>
    </div>
  )
}
