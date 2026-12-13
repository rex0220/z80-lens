// Z80 の命令のニーモニック。
//
// アセンブラが出力した行を「命令」と「データ定義（DB・DW など）」に分けるために使う。
// ここに無い名前でバイトを出力した行は、データとして扱う。

const MNEMONICS = [
  'ADC', 'ADD', 'AND', 'BIT', 'CALL', 'CCF', 'CP', 'CPD', 'CPDR', 'CPI', 'CPIR', 'CPL',
  'DAA', 'DEC', 'DI', 'DJNZ', 'EI', 'EX', 'EXX', 'HALT', 'IM', 'IN', 'INC', 'IND', 'INDR',
  'INI', 'INIR', 'JP', 'JR', 'LD', 'LDD', 'LDDR', 'LDI', 'LDIR', 'NEG', 'NOP', 'OR',
  'OTDR', 'OTIR', 'OUT', 'OUTD', 'OUTI', 'POP', 'PUSH', 'RES', 'RET', 'RETI', 'RETN',
  'RL', 'RLA', 'RLC', 'RLCA', 'RLD', 'RR', 'RRA', 'RRC', 'RRCA', 'RRD', 'RST', 'SBC',
  'SCF', 'SET', 'SLA', 'SLL', 'SRA', 'SRL', 'SUB', 'XOR',
] as const;

/** Z80 の命令のニーモニック（大文字）。非公式の `SLL` を含む。 */
export const Z80_MNEMONICS: ReadonlySet<string> = new Set<string>(MNEMONICS);

/** `name` が Z80 の命令のニーモニックかどうか（大文字・小文字を問わない）。 */
export function isZ80Mnemonic(name: string): boolean {
  return Z80_MNEMONICS.has(name.toUpperCase());
}
