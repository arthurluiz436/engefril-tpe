// Jornada de 42 h semanais a partir de 16/12/2026: capacidade e h/dia seguem a jornada vigente em cada dia.
import { describe, expect, it } from 'vitest'
import { capacidade, horasPorDiaUtil, horasPorSemana, parametrosDoDia, PARAMETROS_VER035 as P } from '../../src/lib/calculo'

const NOVA = { ...P, jornada_seg_qui_min: 570, jornada_sex_min: 540 } // 9h30 e 9h com almoço
const COM_VIGENCIAS = { ...P, vigencias: [{ desde: '2000-01-01', p: P }, { desde: '2026-12-16', p: NOVA }] }
const F = new Set<string>()

describe('jornada de 42 h a partir de 16/12/2026', () => {
  it('escolhe os parâmetros vigentes no dia', () => {
    expect(parametrosDoDia(COM_VIGENCIAS, '2026-12-15').jornada_seg_qui_min).toBe(600)
    expect(parametrosDoDia(COM_VIGENCIAS, '2026-12-16').jornada_seg_qui_min).toBe(570)
    expect(parametrosDoDia(P, '2026-12-16')).toBe(P) // sem vigências: os próprios parâmetros
  })
  it('h por dia útil: 8,8 antes e 8,4 depois; semana de 44 h e 42 h', () => {
    expect(horasPorDiaUtil(COM_VIGENCIAS, '2026-12-01')).toBeCloseTo(8.8)
    expect(horasPorDiaUtil(COM_VIGENCIAS, '2026-12-16')).toBeCloseTo(8.4)
    expect(horasPorSemana(COM_VIGENCIAS, '2026-12-01')).toBeCloseTo(44)
    expect(horasPorSemana(COM_VIGENCIAS, '2027-01-04')).toBeCloseTo(42)
  })
  it('capacidade na semana da troca soma cada dia pela sua jornada', () => {
    // seg 14 e ter 15: 9 h cada; qua 16 e qui 17: 8,5 h cada; sex 18: 8 h
    expect(capacidade('2026-12-14', '2026-12-18', COM_VIGENCIAS, F)).toBeCloseTo(9 * 2 + 8.5 * 2 + 8)
    expect(capacidade('2026-12-07', '2026-12-11', COM_VIGENCIAS, F)).toBeCloseTo(44) // semana antiga intacta
    expect(capacidade('2027-01-04', '2027-01-08', COM_VIGENCIAS, F)).toBeCloseTo(42)
  })
})
