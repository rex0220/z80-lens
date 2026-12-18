/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens DOS: CCP（コマンドを読んで実行するところ）。
 *
 * プロンプト（A>）を出し、1 行を読む。ドライブの切り替え（A:・B:）のほかは、「名前?」と答える
 * （組み込みのコマンドと .COM の実行は、ファイルの機能と一緒に足す）。
 *
 * 改行の決まり: プロンプトは、改行してから出す。コマンドは、何かを出すときに、先に改行する
 * （何も出さないコマンドの後に、空の行ができないように）。
 */
#include "os.h"

#define LINE_MAX 127

/* 読んだ行: [0] 入る数、[1] 読んだ数、[2] から文字。終わりに 0 を置く。 */
static u8 line[LINE_MAX + 3];

/* コマンドの名前（とドライブ）を入れる FCB。 */
static u8 command_fcb[36];

/* 名前の区切りになる文字か（行の終わりの 0 と、空白も）。 */
static u8 is_delimiter(u8 character)
{
    switch (character) {
    case 0:
    case ' ':
    case '=':
    case '.':
    case ':':
    case ';':
    case '<':
    case '>':
    case ',':
        return 1;
    default:
        return 0;
    }
}

static u8 *skip_spaces(u8 *text)
{
    while (*text == ' ') {
        ++text;
    }
    return text;
}

/*
 * text から、名前か拡張子（length 文字）を field に入れる。足りない分は空白、`*` は残りを `?` で埋める。
 * 入りきらない文字は捨てる。区切りの文字の所で止まり、そこを返す。
 */
static u8 *parse_field(u8 *text, u8 *field, u8 length)
{
    u8 fill = ' ';

    while (length) {
        if (fill == ' ' && !is_delimiter(*text)) {
            if (*text == '*') {
                fill = '?';
                ++text;
                continue;
            }
            *field = *text++;
        } else {
            *field = fill;
        }
        ++field;
        --length;
    }
    while (!is_delimiter(*text)) {
        ++text;
    }
    return text;
}

/*
 * text から、`d:名前.拡張子` を fcb に入れる（ドライブ・名前・拡張子。続く 4 バイトは 0）。
 * ドライブは、書いていなければ 0（今のドライブ）。読んだ次の所を返す。
 */
static u8 *parse_name(u8 *text, u8 *fcb)
{
    text = skip_spaces(text);
    fcb[FCB_DRIVE] = 0;
    if (text[0] >= 'A' && text[0] <= 'Z' && text[1] == ':') {
        fcb[FCB_DRIVE] = text[0] - 'A' + 1;
        text += 2;
    }
    text = parse_field(text, fcb + FCB_NAME, 8);
    if (*text == '.') {
        ++text;
        text = parse_field(text, fcb + FCB_NAME + 8, 3);
    } else {
        parse_field(text, fcb + FCB_NAME + 8, 3);
    }
    fcb[12] = 0;
    fcb[13] = 0;
    fcb[14] = 0;
    fcb[15] = 0;
    return text;
}

/* 名前（と拡張子）が、どちらも空か。 */
static u8 is_blank(const u8 *fcb)
{
    return fcb[FCB_NAME] == ' ' && fcb[FCB_NAME + 8] == ' ';
}

/* 打ったとおりのコマンドの名前に `?` を付けて出す（分からないコマンド）。 */
static void unknown(const u8 *text)
{
    new_line();
    while (*text && *text != ' ') {
        con_out(*text++);
    }
    con_out('?');
}

static void execute(u8 *text)
{
    u8 *rest = parse_name(text, command_fcb);
    u8 drive = command_fcb[FCB_DRIVE];

    /* `B:` だけ: ドライブを替える。 */
    if (drive && is_blank(command_fcb) && !*skip_spaces(rest)) {
        if (drive > DRIVE_COUNT) {
            unknown(text);
            return;
        }
        bdos(14, drive - 1);
        return;
    }
    unknown(text);
}

void ccp(void)
{
    u8 *text;
    u8 index;

    for (;;) {
        new_line();
        con_out('A' + current_drive);
        con_out('>');
        line[0] = LINE_MAX;
        read_line(line);
        line[2 + line[1]] = 0;
        for (index = 2; line[index]; ++index) {
            if (line[index] >= 'a' && line[index] <= 'z') {
                line[index] -= 0x20;
            }
        }
        text = skip_spaces(line + 2);
        if (!*text) {
            continue;
        }
        execute(text);
    }
}
