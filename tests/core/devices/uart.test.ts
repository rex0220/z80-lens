import { describe, expect, it } from 'vitest';
import {
  PortIOBus,
  UART_BREAK_CHARACTER,
  UART_CONTROL_CLEAR_BREAK,
  UART_CONTROL_CLEAR_RX,
  UART_CONTROL_RX_INTERRUPT_ENABLE,
  UART_DEFAULT_RX_CAPACITY,
  UART_DEFAULT_TX_CAPACITY,
  UART_STATUS_BREAK,
  UART_STATUS_RX_READY,
  UART_STATUS_TX_READY,
  Uart,
} from '../../../src/core';

const DATA = 0x00;
const STATUS = 0x01;

/** 受信 FIFO を、データポートの読み出しで空になるまで取り出す（上限つき）。 */
function readAll(uart: Uart, limit = 10_000): number[] {
  const values: number[] = [];
  for (let i = 0; i < limit && (uart.read(STATUS) & UART_STATUS_RX_READY) !== 0; i++) {
    values.push(uart.read(DATA));
  }
  return values;
}

describe('Uart: 定数', () => {
  it('ステータスと制御のビットは要件の表のとおり', () => {
    expect(UART_STATUS_RX_READY).toBe(0x01);
    expect(UART_STATUS_TX_READY).toBe(0x02);
    expect(UART_STATUS_BREAK).toBe(0x04);
    expect(UART_CONTROL_CLEAR_RX).toBe(0x01);
    expect(UART_CONTROL_CLEAR_BREAK).toBe(0x02);
    expect(UART_CONTROL_RX_INTERRUPT_ENABLE).toBe(0x04);
    expect(UART_BREAK_CHARACTER).toBe(0x03);
  });

  it('受信 FIFO の既定の容量は 4KB 以上', () => {
    expect(UART_DEFAULT_RX_CAPACITY).toBeGreaterThanOrEqual(4096);
    expect(UART_DEFAULT_TX_CAPACITY).toBe(0x10000);
  });
});

describe('Uart: 構築', () => {
  it('既定のポートは 0x00（データ）と 0x01（ステータス / 制御）', () => {
    expect(new Uart().ports).toEqual([0x00, 0x01]);
  });

  it('最初は、受信なし・送信可能・Break なし', () => {
    const uart = new Uart();
    expect(uart.read(STATUS)).toBe(UART_STATUS_TX_READY);
    expect(uart.getState()).toEqual({
      rxCount: 0,
      rxCapacity: 4096,
      rxDroppedCount: 0,
      breakDetected: false,
      rxInterruptEnabled: false,
      txCount: 0,
      txDroppedCount: 0,
    });
  });

  it('ポートを変えられる', () => {
    const uart = new Uart({ dataPort: 0x80, statusPort: 0x81 });
    expect(uart.ports).toEqual([0x80, 0x81]);

    uart.receive(0x41);
    expect(uart.read(0x81)).toBe(UART_STATUS_RX_READY | UART_STATUS_TX_READY);
    expect(uart.read(0x80)).toBe(0x41);
    uart.write(0x80, 0x42);
    expect(uart.takeOutput()).toEqual([0x42]);
  });

  it.each([
    { options: { dataPort: 0x100 }, name: 'データポートが範囲外' },
    { options: { statusPort: -1 }, name: 'ステータスポートが範囲外' },
    { options: { dataPort: 1.5 }, name: 'ポートが整数でない' },
    { options: { dataPort: 0x05, statusPort: 0x05 }, name: '2 つのポートが同じ' },
    { options: { dataPort: 0x01 }, name: 'データポートが既定のステータスポートと同じ' },
    { options: { rxCapacity: 0 }, name: '受信 FIFO の容量が 0' },
    { options: { rxCapacity: 1.5 }, name: '受信 FIFO の容量が整数でない' },
    { options: { txCapacity: 0 }, name: '送信バッファの容量が 0' },
  ])('$name なら例外になる', ({ options }) => {
    expect(() => new Uart(options)).toThrow(RangeError);
  });

  it('割り当てていないポートの読み出しは 0xFF、書き込みは無視する', () => {
    const uart = new Uart();
    uart.receive(0x41);
    expect(uart.read(0x02)).toBe(0xFF);
    uart.write(0x02, 0x55);
    expect(uart.getState()).toMatchObject({ rxCount: 1, txCount: 0 });
  });
});

// ---------------------------------------------------------------------------
// 受信
// ---------------------------------------------------------------------------

describe('Uart: 受信 FIFO', () => {
  it('空のときにデータを読むと 0x00 が返り、何度読んでも状態は変わらない', () => {
    const uart = new Uart();
    const before = uart.getState();
    for (let i = 0; i < 5; i++) {
      expect(uart.read(DATA)).toBe(0x00);
    }
    expect(uart.getState()).toEqual(before);
  });

  it('入れた順に 1 バイトずつ取り出せる', () => {
    const uart = new Uart();
    expect(uart.receive([0x48, 0x69, 0x21])).toBe(3);

    expect(uart.read(DATA)).toBe(0x48);
    expect(uart.read(DATA)).toBe(0x69);
    expect(uart.getState().rxCount).toBe(1);
    expect(uart.read(DATA)).toBe(0x21);
    expect(uart.read(DATA)).toBe(0x00);
  });

  it('ステータスの bit0 は、FIFO が空でない間だけ 1', () => {
    const uart = new Uart();
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(0);

    uart.receive([0x41, 0x42]);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(UART_STATUS_RX_READY);
    uart.read(DATA);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(UART_STATUS_RX_READY);
    uart.read(DATA);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(0);
  });

  it('届いた 0x00 と「空」は、ステータスで区別できる', () => {
    const uart = new Uart();
    uart.receive(0x00);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(UART_STATUS_RX_READY);
    expect(uart.read(DATA)).toBe(0x00);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(0);
  });

  it('1 バイト・配列・Uint8Array・空の配列を受け取れる', () => {
    const uart = new Uart();
    expect(uart.receive(0x41)).toBe(1);
    expect(uart.receive([0x42, 0x43])).toBe(2);
    expect(uart.receive(Uint8Array.of(0x44, 0xFF))).toBe(2);
    expect(uart.receive([])).toBe(0);
    expect(readAll(uart)).toEqual([0x41, 0x42, 0x43, 0x44, 0xFF]);
  });

  it.each([
    { data: [0x41, 0x100, 0x42], name: '0x100' },
    { data: [0x41, -1], name: '負の値' },
    { data: [1.5], name: '整数でない値' },
    { data: [Number.NaN], name: 'NaN' },
  ])('$name を含むと例外になり、1 バイトも入らない', ({ data }) => {
    const uart = new Uart();
    uart.receive(0x7F);
    expect(() => uart.receive(data)).toThrow(RangeError);
    expect(uart.getState()).toMatchObject({ rxCount: 1, rxDroppedCount: 0 });
    expect(readAll(uart)).toEqual([0x7F]);
  });

  it('1 バイトの受信でも範囲外は例外', () => {
    expect(() => new Uart().receive(0x100)).toThrow(RangeError);
  });
});

describe('Uart: 受信 FIFO の境界', () => {
  it('ちょうど満杯までは入り、捨てた数は 0', () => {
    const uart = new Uart({ rxCapacity: 4 });
    expect(uart.receive([1, 2, 3, 4])).toBe(4);
    expect(uart.getState()).toMatchObject({ rxCount: 4, rxCapacity: 4, rxDroppedCount: 0 });
  });

  it('満杯のときに届いた 1 バイトは捨てられ、数に数える（中身は変わらない）', () => {
    const uart = new Uart({ rxCapacity: 4 });
    uart.receive([1, 2, 3, 4]);

    expect(uart.receive(5)).toBe(0);

    expect(uart.getState()).toMatchObject({ rxCount: 4, rxDroppedCount: 1 });
    expect(readAll(uart)).toEqual([1, 2, 3, 4]);
  });

  it('入りきらない場合は、古い側が入り、新しい側が捨てられる', () => {
    const uart = new Uart({ rxCapacity: 4 });
    expect(uart.receive([1, 2, 3, 4, 5, 6])).toBe(4);
    expect(uart.getState()).toMatchObject({ rxCount: 4, rxDroppedCount: 2 });
    expect(readAll(uart)).toEqual([1, 2, 3, 4]);
  });

  it('途中まで入っている状態で、空きの分だけ入る', () => {
    const uart = new Uart({ rxCapacity: 4 });
    uart.receive([1, 2, 3]);
    expect(uart.receive([4, 5])).toBe(1);
    expect(uart.getState()).toMatchObject({ rxCount: 4, rxDroppedCount: 1 });
    expect(readAll(uart)).toEqual([1, 2, 3, 4]);
  });

  it('1 バイト読めば、また 1 バイト入る', () => {
    const uart = new Uart({ rxCapacity: 4 });
    uart.receive([1, 2, 3, 4]);
    expect(uart.read(DATA)).toBe(1);

    expect(uart.receive([5, 6])).toBe(1);

    expect(readAll(uart)).toEqual([2, 3, 4, 5]);
    expect(uart.getState().rxDroppedCount).toBe(1);
  });

  it('捨てた数は累計で、FIFO を読み切っても 0 に戻らない', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.receive([1, 2, 3]);
    readAll(uart);
    uart.receive([4, 5, 6, 7]);
    expect(uart.getState().rxDroppedCount).toBe(1 + 2);
  });

  it('既定の容量: 4096 バイトは入り、4097 バイト目は捨てられる', () => {
    const uart = new Uart();
    const data = Uint8Array.from({ length: 4097 }, (_, index) => index & 0xFF);

    expect(uart.receive(data)).toBe(4096);

    expect(uart.getState()).toMatchObject({ rxCount: 4096, rxDroppedCount: 1 });
    const read = readAll(uart);
    expect(read).toHaveLength(4096);
    expect(read).toEqual(Array.from(data.subarray(0, 4096)));
  });

  it('入れては読む、を容量の何倍も繰り返しても順序が保たれる', () => {
    const uart = new Uart({ rxCapacity: 8 });
    const read: number[] = [];
    for (let round = 0; round < 100; round++) {
      expect(uart.receive([round & 0xFF, (round + 100) & 0xFF, 0x55])).toBe(3);
      read.push(...readAll(uart));
    }
    expect(read).toHaveLength(300);
    expect(read.slice(0, 6)).toEqual([0, 100, 0x55, 1, 101, 0x55]);
    expect(uart.getState().rxDroppedCount).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// ステータスと制御
// ---------------------------------------------------------------------------

describe('Uart: ステータスの読み出し', () => {
  it('送信可能（bit1）は常に 1', () => {
    const uart = new Uart({ txCapacity: 2 });
    expect(uart.read(STATUS) & UART_STATUS_TX_READY).toBe(UART_STATUS_TX_READY);
    // 送信バッファがあふれていても 1 のまま
    for (let i = 0; i < 10; i++) {
      uart.write(DATA, 0x41);
    }
    expect(uart.read(STATUS) & UART_STATUS_TX_READY).toBe(UART_STATUS_TX_READY);
  });

  it('bit3〜7 は常に 0', () => {
    const uart = new Uart();
    uart.receive(0xFF);
    uart.sendBreak();
    uart.write(STATUS, 0xFC);
    expect(uart.read(STATUS) & 0xF8).toBe(0x00);
  });

  it('何度読んでも、受信 FIFO も Break フラグも変わらない（非破壊）', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42]);
    uart.sendBreak();
    const before = uart.getState();

    for (let i = 0; i < 100; i++) {
      expect(uart.read(STATUS)).toBe(
        UART_STATUS_RX_READY | UART_STATUS_TX_READY | UART_STATUS_BREAK,
      );
    }

    expect(uart.getState()).toEqual(before);
    expect(readAll(uart)).toEqual([0x41, 0x42, 0x03]);
  });
});

describe('Uart: 制御レジスタ（bit0 = 受信 FIFO のクリア）', () => {
  it('1 を書くと受信 FIFO が空になる', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42, 0x43]);

    uart.write(STATUS, UART_CONTROL_CLEAR_RX);

    expect(uart.getState().rxCount).toBe(0);
    expect(uart.read(STATUS) & UART_STATUS_RX_READY).toBe(0);
    expect(uart.read(DATA)).toBe(0x00);
  });

  it('0 を書いても何も起きない', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42]);
    uart.write(STATUS, 0x00);
    expect(readAll(uart)).toEqual([0x41, 0x42]);
  });

  it('クリアの後も、また受信できる', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.receive([1, 2]);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    expect(uart.receive([3, 4])).toBe(2);
    expect(readAll(uart)).toEqual([3, 4]);
  });

  it('捨てた数の累計と送信バッファは消えない', () => {
    const uart = new Uart({ rxCapacity: 1 });
    uart.receive([1, 2, 3]);
    uart.write(DATA, 0x41);

    uart.write(STATUS, UART_CONTROL_CLEAR_RX);

    expect(uart.getState()).toMatchObject({ rxCount: 0, rxDroppedCount: 2, txCount: 1 });
  });

  it('Break フラグは消えない', () => {
    const uart = new Uart();
    uart.sendBreak();
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    expect(uart.getState()).toMatchObject({ rxCount: 0, breakDetected: true });
  });
});

describe('Uart: Break', () => {
  it('sendBreak は Break フラグを立て、0x03 を受信 FIFO に入れる', () => {
    const uart = new Uart();
    uart.receive(0x41);

    uart.sendBreak();

    expect(uart.read(STATUS)).toBe(
      UART_STATUS_RX_READY | UART_STATUS_TX_READY | UART_STATUS_BREAK,
    );
    expect(uart.getState()).toMatchObject({ breakDetected: true, rxCount: 2 });
    expect(readAll(uart)).toEqual([0x41, 0x03]);
  });

  it('0x03 をデータとして読んでも、Break フラグは消えない', () => {
    const uart = new Uart();
    uart.sendBreak();
    expect(uart.read(DATA)).toBe(0x03);
    expect(uart.read(STATUS) & UART_STATUS_BREAK).toBe(UART_STATUS_BREAK);
  });

  it('制御の bit1 に 1 を書いたときだけ消える', () => {
    const uart = new Uart();
    uart.sendBreak();

    uart.write(STATUS, 0x00);
    expect(uart.getState().breakDetected).toBe(true);
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.getState().breakDetected).toBe(true);
    uart.write(STATUS, 0xF8);
    expect(uart.getState().breakDetected).toBe(true);

    uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);
    expect(uart.getState().breakDetected).toBe(false);
    expect(uart.read(STATUS) & UART_STATUS_BREAK).toBe(0);
  });

  it('bit1 だけを書いた場合、受信 FIFO（0x03 を含む）は残る', () => {
    const uart = new Uart();
    uart.receive(0x41);
    uart.sendBreak();

    uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);

    expect(readAll(uart)).toEqual([0x41, 0x03]);
  });

  it('bit0 と bit1 を同時に書くと、受信 FIFO と Break フラグの両方が消える', () => {
    const uart = new Uart();
    uart.receive(0x41);
    uart.sendBreak();

    uart.write(STATUS, UART_CONTROL_CLEAR_RX | UART_CONTROL_CLEAR_BREAK);

    expect(uart.read(STATUS)).toBe(UART_STATUS_TX_READY);
  });

  it('何度 Break を送っても、1 回のクリアで消える', () => {
    const uart = new Uart();
    uart.sendBreak();
    uart.sendBreak();
    uart.sendBreak();
    expect(uart.getState().rxCount).toBe(3);

    uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);

    expect(uart.getState().breakDetected).toBe(false);
  });

  it('クリアの後にもう一度 Break を送れば、また立つ', () => {
    const uart = new Uart();
    uart.sendBreak();
    uart.write(STATUS, UART_CONTROL_CLEAR_BREAK);
    uart.sendBreak();
    expect(uart.getState().breakDetected).toBe(true);
  });

  it('受信 FIFO が満杯でもフラグは立つ（0x03 は捨てられ、数に数える）', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.receive([0x41, 0x42]);

    uart.sendBreak();

    expect(uart.getState()).toMatchObject({ breakDetected: true, rxCount: 2, rxDroppedCount: 1 });
    expect(readAll(uart)).toEqual([0x41, 0x42]);
  });

  it('receive で 0x03 を入れただけでは、Break フラグは立たない', () => {
    const uart = new Uart();
    uart.receive(0x03);
    expect(uart.getState().breakDetected).toBe(false);
  });
});

describe('Uart: 制御レジスタ（bit2 = 受信割り込みの許可）', () => {
  it('1 を書くと有効、0 を書くと解除（書いた値を保持する）', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.getState().rxInterruptEnabled).toBe(true);
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.getState().rxInterruptEnabled).toBe(true);
    uart.write(STATUS, 0x00);
    expect(uart.getState().rxInterruptEnabled).toBe(false);
  });

  it('FIFO のクリアだけを書く（0x01）と、割り込みの許可も解除される', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.write(STATUS, UART_CONTROL_CLEAR_RX);
    expect(uart.getState().rxInterruptEnabled).toBe(false);
  });

  it('許可を保ったまま FIFO を消すには、bit2 も 1 にして書く（0x05）', () => {
    const uart = new Uart();
    uart.receive(0x41);
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);

    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE | UART_CONTROL_CLEAR_RX);

    expect(uart.getState()).toMatchObject({ rxInterruptEnabled: true, rxCount: 0 });
  });

  it('ステータスには現れず、受信の動作も変えない', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.read(STATUS)).toBe(UART_STATUS_TX_READY);
    uart.receive(0x41);
    expect(uart.read(DATA)).toBe(0x41);
  });
});

describe('Uart: 受信割り込みの要求（interruptRequested）', () => {
  it('「許可（bit2）が 1」かつ「受信 FIFO が空でない」あいだだけ、真', () => {
    const uart = new Uart();
    expect(uart.interruptRequested).toBe(false);

    // 許可だけ（FIFO は空）
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.interruptRequested).toBe(false);

    // 許可があり、FIFO にデータがある
    uart.receive([0x41, 0x42]);
    expect(uart.interruptRequested).toBe(true);

    // 1 文字読んでも、まだ残っている
    expect(uart.read(DATA)).toBe(0x41);
    expect(uart.interruptRequested).toBe(true);

    // 最後の 1 文字を読むと、下がる
    expect(uart.read(DATA)).toBe(0x42);
    expect(uart.interruptRequested).toBe(false);
  });

  it('許可が無ければ、FIFO にデータがあっても偽', () => {
    const uart = new Uart();
    uart.receive(0x41);
    expect(uart.interruptRequested).toBe(false);
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.interruptRequested).toBe(true);
    // 許可を解除すると下がる（FIFO の中身は残る）
    uart.write(STATUS, 0x00);
    expect(uart.interruptRequested).toBe(false);
    expect(uart.peekReceived()).toEqual([0x41]);
  });

  it('FIFO を消すと下がる（許可を保って消しても、許可ごと消しても）', () => {
    for (const control of [
      UART_CONTROL_RX_INTERRUPT_ENABLE | UART_CONTROL_CLEAR_RX,
      UART_CONTROL_CLEAR_RX,
    ]) {
      const uart = new Uart();
      uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
      uart.receive(0x41);
      expect(uart.interruptRequested).toBe(true);
      uart.write(STATUS, control);
      expect(uart.interruptRequested).toBe(false);
    }
  });

  it('Break（Ctrl+C）は 0x03 を FIFO に入れるので、受信割り込みとして届く', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.sendBreak();
    expect(uart.interruptRequested).toBe(true);
    // Break フラグを消しても、0x03 を読むまでは下がらない
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE | UART_CONTROL_CLEAR_BREAK);
    expect(uart.interruptRequested).toBe(true);
    expect(uart.read(DATA)).toBe(UART_BREAK_CHARACTER);
    expect(uart.interruptRequested).toBe(false);
  });

  it('Break フラグだけ（0x03 が満杯で捨てられた）では、新しい要求にならない', () => {
    const uart = new Uart({ rxCapacity: 1 });
    uart.receive(0x41);
    uart.sendBreak();
    expect(uart.getState().breakDetected).toBe(true);
    // 要求は、先に入っていた 1 文字のぶん
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    expect(uart.interruptRequested).toBe(true);
    uart.read(DATA);
    expect(uart.interruptRequested).toBe(false);
    expect(uart.getState().breakDetected).toBe(true);
  });

  it('読んでも状態は変わらず、変化も届けない', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.receive(0x41);
    let changes = 0;
    uart.changeListener = () => {
      changes++;
    };
    const before = uart.getState();
    for (let i = 0; i < 3; i++) {
      expect(uart.interruptRequested).toBe(true);
    }
    expect(uart.getState()).toEqual(before);
    expect(changes).toBe(0);
  });

  it('reset で下がる', () => {
    const uart = new Uart();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.receive(0x41);
    uart.reset();
    expect(uart.interruptRequested).toBe(false);
    // 許可も消えているので、次の受信でも上がらない
    uart.receive(0x42);
    expect(uart.interruptRequested).toBe(false);
  });

  it('巻き戻し（変化の undo / redo）に合わせて、上がり下がりする', () => {
    const uart = new Uart();
    const changes: { undo(): void; redo(): void }[] = [];
    uart.changeListener = (change) => {
      changes.push(change);
    };
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE); // 0: 許可
    uart.receive(0x41); //                                   1: 受信
    uart.read(DATA); //                                      2: 読み出し
    expect(changes).toHaveLength(3);
    expect(uart.interruptRequested).toBe(false);

    changes[2]?.undo();
    expect(uart.interruptRequested).toBe(true);
    changes[1]?.undo();
    expect(uart.interruptRequested).toBe(false);
    changes[1]?.redo();
    expect(uart.interruptRequested).toBe(true);
    changes[1]?.undo();
    changes[0]?.undo();
    changes[1]?.redo();
    expect(uart.interruptRequested).toBe(false);
  });
});

describe('Uart: 制御レジスタの予約ビット', () => {
  it('bit3〜7 だけを書いても、受信 FIFO・Break・送信バッファは変わらない', () => {
    const uart = new Uart();
    uart.receive([0x41, 0x42]);
    uart.sendBreak();
    uart.write(DATA, 0x55);

    uart.write(STATUS, 0xF8);

    expect(uart.getState()).toMatchObject({
      rxCount: 3,
      breakDetected: true,
      rxInterruptEnabled: false,
      txCount: 1,
    });
  });

  it('0xFF を書くと、定義済みの 3 ビットがすべて作用する', () => {
    const uart = new Uart();
    uart.receive(0x41);
    uart.sendBreak();

    uart.write(STATUS, 0xFF);

    expect(uart.getState()).toMatchObject({
      rxCount: 0,
      breakDetected: false,
      rxInterruptEnabled: true,
    });
  });
});

// ---------------------------------------------------------------------------
// 送信
// ---------------------------------------------------------------------------

describe('Uart: 送信', () => {
  it('書いたバイトが、書いた順に takeOutput で取り出せる', () => {
    const uart = new Uart();
    uart.write(DATA, 0x48);
    uart.write(DATA, 0x69);
    expect(uart.getState().txCount).toBe(2);

    expect(uart.takeOutput()).toEqual([0x48, 0x69]);
  });

  it('takeOutput の後は空になり、次の呼び出しはその後に書いた分だけを返す', () => {
    const uart = new Uart();
    uart.write(DATA, 0x41);
    uart.takeOutput();

    expect(uart.takeOutput()).toEqual([]);
    expect(uart.getState().txCount).toBe(0);

    uart.write(DATA, 0x42);
    expect(uart.takeOutput()).toEqual([0x42]);
  });

  it('0x00 や 0xFF もそのまま運ぶ（変換しない）', () => {
    const uart = new Uart();
    for (const value of [0x00, 0x0A, 0x0D, 0x7F, 0x80, 0xFF]) {
      uart.write(DATA, value);
    }
    expect(uart.takeOutput()).toEqual([0x00, 0x0A, 0x0D, 0x7F, 0x80, 0xFF]);
  });

  it('値は下位 8bit だけを運ぶ', () => {
    const uart = new Uart();
    uart.write(DATA, 0x141);
    expect(uart.takeOutput()).toEqual([0x41]);
  });

  it('送信は受信 FIFO に影響しない（ループバックしない）', () => {
    const uart = new Uart();
    uart.write(DATA, 0x41);
    expect(uart.getState().rxCount).toBe(0);
    expect(uart.read(DATA)).toBe(0x00);
  });

  it('受信は送信バッファに影響しない', () => {
    const uart = new Uart();
    uart.receive(0x41);
    expect(uart.takeOutput()).toEqual([]);
  });

  it('送信バッファがあふれると古い側を捨て、数に数える', () => {
    const uart = new Uart({ txCapacity: 4 });
    for (let value = 1; value <= 6; value++) {
      uart.write(DATA, value);
    }

    expect(uart.getState()).toMatchObject({ txCount: 4, txDroppedCount: 2 });
    expect(uart.takeOutput()).toEqual([3, 4, 5, 6]);
  });

  it('ちょうど容量までなら何も捨てない', () => {
    const uart = new Uart({ txCapacity: 4 });
    for (let value = 1; value <= 4; value++) {
      uart.write(DATA, value);
    }
    expect(uart.getState()).toMatchObject({ txCount: 4, txDroppedCount: 0 });
  });

  it('既定の容量（64KB）を超えて書いても、バッファは 64KB で頭打ちになる', () => {
    const uart = new Uart();
    for (let i = 0; i < 0x10000 + 10; i++) {
      uart.write(DATA, i & 0xFF);
    }
    expect(uart.getState()).toMatchObject({ txCount: 0x10000, txDroppedCount: 10 });
    const output = uart.takeOutput();
    expect(output).toHaveLength(0x10000);
    expect(output[0]).toBe(10); // 先頭の 10 バイト（0〜9）が捨てられた
  });

  it('takeOutput が返した配列を書き換えても、次の出力には影響しない', () => {
    const uart = new Uart();
    uart.write(DATA, 0x41);
    uart.takeOutput().push(0x99);
    uart.write(DATA, 0x42);
    expect(uart.takeOutput()).toEqual([0x42]);
  });
});

// ---------------------------------------------------------------------------
// リセットと状態
// ---------------------------------------------------------------------------

describe('Uart: reset と getState', () => {
  it('reset で、受信 FIFO・送信バッファ・Break・割り込みの許可・捨てた数がすべて戻る', () => {
    const uart = new Uart({ rxCapacity: 2, txCapacity: 2 });
    const initial = uart.getState();
    uart.receive([1, 2, 3]);
    uart.sendBreak();
    uart.write(STATUS, UART_CONTROL_RX_INTERRUPT_ENABLE);
    uart.write(DATA, 0x41);
    uart.write(DATA, 0x42);
    uart.write(DATA, 0x43);
    expect(uart.getState()).not.toEqual(initial);

    uart.reset();

    expect(uart.getState()).toEqual(initial);
    expect(uart.read(STATUS)).toBe(UART_STATUS_TX_READY);
    expect(uart.read(DATA)).toBe(0x00);
    expect(uart.takeOutput()).toEqual([]);
  });

  it('reset の後も、容量は構築時のまま', () => {
    const uart = new Uart({ rxCapacity: 2 });
    uart.reset();
    expect(uart.receive([1, 2, 3])).toBe(2);
    expect(uart.getState().rxCapacity).toBe(2);
  });

  it('getState が返したオブジェクトは、後の操作で変わらない', () => {
    const uart = new Uart();
    const before = uart.getState();
    uart.receive(0x41);
    uart.sendBreak();
    expect(before).toMatchObject({ rxCount: 0, breakDetected: false });
  });
});

describe('Uart: バス経由', () => {
  it('PortIOBus に割り当てると、ポート 0x00 / 0x01 で読み書きできる', () => {
    const bus = new PortIOBus();
    const uart = new Uart();
    bus.attach(uart.ports, uart);

    uart.receive(0x41);
    expect(bus.read(0x01)).toBe(UART_STATUS_RX_READY | UART_STATUS_TX_READY);
    expect(bus.read(0x00)).toBe(0x41);
    expect(bus.read(0x01)).toBe(UART_STATUS_TX_READY);

    bus.write(0x00, 0x5A);
    expect(uart.takeOutput()).toEqual([0x5A]);

    uart.sendBreak();
    bus.write(0x01, UART_CONTROL_CLEAR_RX | UART_CONTROL_CLEAR_BREAK);
    expect(bus.read(0x01)).toBe(UART_STATUS_TX_READY);
  });
});
