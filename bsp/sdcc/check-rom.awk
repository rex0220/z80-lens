# SPDX-License-Identifier: MIT
#
# Intel HEX のデータが、すべて ROM（0x3FFF まで）に入っているかを確かめる（Makefile がリンクの後に呼ぶ）。
# SDCC のリンカは ROM の終わりを確かめず、大きなプログラムは、何も言わずに RAM（0x4000 から）へはみ出す。
#
#   awk -f check-rom.awk examples/hello.ihx
#
# 越えていれば、いちばん後ろの番地を出して、1 で終わる。POSIX の awk の関数だけを使う。

function hex(text,    i, value) {
    value = 0
    for (i = 1; i <= length(text); i++) {
        value = value * 16 + index("0123456789ABCDEF", toupper(substr(text, i, 1))) - 1
    }
    return value
}

# データのレコード（種類 00）で、長さが 0 でないもの。
/^:/ && substr($0, 8, 2) == "00" && hex(substr($0, 2, 2)) > 0 {
    last = hex(substr($0, 4, 4)) + hex(substr($0, 2, 2)) - 1
    if (last > max) {
        max = last
    }
}

END {
    if (max > 16383) {
        printf "%s: the program reaches 0x%04X, past the end of ROM (0x3FFF)\n", FILENAME, max
        exit 1
    }
}
