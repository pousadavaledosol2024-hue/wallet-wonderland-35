import { describe, it, expect } from 'vitest';
import { conflictsFor, conflictPairs } from '@/lib/reservation-conflicts';
const a = { id:'manual',room_id:'room',check_in:'2026-12-03',check_out:'2026-12-05',status:'hospedado' };
const b = {...a,id:'airbnb',status:'confirmada'};
describe('conflitos de quarto', () => {
 it('detecta manual e Airbnb no mesmo quarto e período uma única vez', () => expect(conflictPairs([a,b])).toEqual([{a,b}]));
 it('ignora a própria reserva e outro quarto', () => expect(conflictsFor(a,[a,{...b,room_id:'outro'}])).toEqual([]));
 it('check-out exclusivo libera o quarto para a próxima entrada', () => expect(conflictsFor(a,[{...b,check_in:'2026-12-05',check_out:'2026-12-06'}])).toEqual([]));
 it('bloqueios também ocupam, cancelados e finalizados não', () => { expect(conflictsFor(a,[{...b,status:'bloqueio'}])).toHaveLength(1); expect(conflictsFor(a,[{...b,status:'cancelada'},{...b,status:'finalizada'}])).toHaveLength(0); });
 it('troca confere a ocupação do destino sem excluir a outra reserva', () => expect(conflictsFor({...a,room_id:'destino'},[{...b,room_id:'destino'}])).toHaveLength(1));
});
