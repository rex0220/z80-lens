import { createContext, memo, useContext } from 'react';
import type { ReactNode } from 'react';
import type { SlotId } from '../model/layout';

// パネルの置き場所（docs/architecture.md SU2-3 (a)・(f)）。
// 画面の部品は 1 組のまま、置き場所ごとに名前を付けて、並びの枠が、どこに置くかを決める。

/** 並びの枠が、置き場所に伝えること。 */
export interface SlotFrame {
  /** 今、見えている置き場所。入っていない置き場所は、中身を描き直さない。 */
  readonly visible: ReadonlySet<SlotId>;
}

/**
 * 並びの枠の文脈。値が無いとき（縦に積む並び）は、すべての置き場所が見えている。
 */
export const SlotFrameContext = createContext<SlotFrame | undefined>(undefined);

interface SlotBodyProps {
  /** 置き場所が見えているか。 */
  readonly active: boolean;
  readonly children: ReactNode;
}

/**
 * 置き場所の中身。見えていないあいだは、親が描き直しても、中身を描き直さない（前に描いたままにする）。
 * 見えるようになった時に、その時の中身で描き直す。見えているあいだは、今までどおり、親と一緒に描き直す。
 * 中のパネルが自分で持っている状態と、文脈（言語）の変化は、止めない。
 */
const SlotBody = memo(
  function SlotBody({ children }: SlotBodyProps) {
    return children;
  },
  (_previous, next) => !next.active,
);

interface SlotProps {
  /** 置き場所の名前。 */
  readonly id: SlotId;
  /** 縦に積む並びのときの指定。 */
  readonly className?: string;
  readonly children: ReactNode;
}

/** パネル（またはパネルの組）の置き場所。 */
export function Slot({ id, className, children }: SlotProps) {
  const frame = useContext(SlotFrameContext);
  const active = frame === undefined || frame.visible.has(id);
  return (
    <div data-slot={id} className={className}>
      <SlotBody active={active}>{children}</SlotBody>
    </div>
  );
}
