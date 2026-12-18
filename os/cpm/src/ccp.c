/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens DOS: CCP（コマンドを読んで実行するところ）。
 *
 * プロンプト（A>）を出し、1 行を読む。
 *   A:・B:            ドライブを替える
 *   DIR [名前]        ファイルの一覧（* と ? を使える）
 *   TYPE 名前         ファイルの中身を出す（0x1A まで。キーを押すと止まる）
 *   ERA 名前          消す（* と ? を使える。*.* のときは確かめる）
 *   REN 新=今         名前を替える
 *   HELP              ここのコマンドの一覧を出す（ディスクは使わない）
 *   ほか              名前.COM を 0x0100 に読んで、呼ぶ
 *
 * 改行の決まり: プロンプトは、改行してから出す。コマンドは、何かを出すときに、先に改行する
 * （何も出さないコマンドの後に、空の行ができないように）。
 */
#include "os.h"

#define LINE_MAX 127
#define FAILED 0xFF

/* 読んだ行: [0] 入る数、[1] 読んだ数、[2] から文字。終わりに 0 を置く。 */
static u8 line[LINE_MAX + 3];

/* コマンドの名前（とドライブ）を入れる FCB。組み込みのコマンドは、引数のファイルの FCB として使う。 */
static u8 command_fcb[36];

static const char NO_FILE[] = "No file";

/*
 * HELP の答え。コマンドを足したら、ここと、初期ディスクの disk/README.TXT の「Commands」の所
 * （同じ文。tests/os/ccp.test.ts が比べる）にも足す。
 */
static const char HELP_TEXT[] =
    "Commands\r\n"
    "  DIR [name]       list files (* and ? are wildcards)\r\n"
    "  TYPE name        show a text file\r\n"
    "  ERA name         erase files\r\n"
    "  REN new=old      rename a file\r\n"
    "  A:  B:           change the drive\r\n"
    "  name [args]      run name.COM (try DIR *.COM)\r\n"
    "  HELP             show this list";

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
    case '[':
    case ']':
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

/* 名前か拡張子に `?` があるか。 */
static u8 has_wildcard(const u8 *fcb)
{
    u8 index;

    for (index = FCB_NAME; index <= NAME_LENGTH; ++index) {
        if (fcb[index] == '?') {
            return 1;
        }
    }
    return 0;
}

/* 改行してから、文を出す。 */
static void say(const char *text)
{
    new_line();
    print(text);
}

/* text の先頭の語（空白の前まで）に `?` を付けて出す（分からないコマンド・使えない引数）。 */
static void unknown(u8 *text)
{
    new_line();
    text = skip_spaces(text);
    while (*text && *text != ' ') {
        con_out(*text++);
    }
    con_out('?');
}

/* command_fcb を引数にして、BDOS を呼ぶ。 */
static u8 call(u8 function)
{
    return (u8)bdos(function, (u16)command_fcb);
}

/* DIR [名前]: 1 行に 4 つずつ、`A: NAME     EXT : NAME     EXT` の形で出す。 */
static void dir(u8 *text)
{
    u8 code;
    u8 index;
    u8 column = 0;
    const u8 *entry;

    parse_name(text, command_fcb);
    if (is_blank(command_fcb)) {
        for (index = FCB_NAME; index <= NAME_LENGTH; ++index) {
            command_fcb[index] = '?';
        }
    }
    code = call(17);
    if (code == FAILED) {
        say(NO_FILE);
        return;
    }
    do {
        if (column) {
            print(" :");
        } else {
            new_line();
            con_out('A' + (command_fcb[FCB_DRIVE] ? command_fcb[FCB_DRIVE] - 1 : current_drive));
            con_out(':');
        }
        con_out(' ');
        entry = DEFAULT_DMA + (u8)(code << 5);
        for (index = FCB_NAME; index <= NAME_LENGTH; ++index) {
            if (index == FCB_NAME + 8) {
                con_out(' ');
            }
            con_out(entry[index] & 0x7F);
        }
        column = (column + 1) & 3;
        code = call(18);
    } while (code != FAILED);
}

/* TYPE 名前 */
static void type(u8 *text)
{
    u8 index;
    u8 character;

    parse_name(text, command_fcb);
    if (is_blank(command_fcb) || has_wildcard(command_fcb)) {
        unknown(text);
        return;
    }
    command_fcb[FCB_CURRENT] = 0;
    if (call(15) == FAILED) {
        say(NO_FILE);
        return;
    }
    new_line();
    while (!call(20)) {
        for (index = 0; index < RECORD_SIZE; ++index) {
            character = DEFAULT_DMA[index];
            if (character == EOF_MARK) {
                return;
            }
            con_out(character);
        }
        if (con_status()) {
            con_in();
            return;
        }
    }
}

/* ERA 名前 */
static void era(u8 *text)
{
    u8 index;

    parse_name(text, command_fcb);
    if (is_blank(command_fcb)) {
        unknown(text);
        return;
    }
    for (index = FCB_NAME; index <= NAME_LENGTH && command_fcb[index] == '?'; ++index) {
    }
    if (index > NAME_LENGTH) {
        /* 全部を消す: 確かめる（読んだ行は、もう使わないので、同じ場所に読む）。 */
        say("ALL (Y/N)?");
        line[0] = LINE_MAX;
        read_line(line);
        if (line[1] != 1 || (line[2] | 0x20) != 'y') {
            return;
        }
    }
    if (call(19) == FAILED) {
        say(NO_FILE);
    }
}

/* REN 新しい名前=今の名前 */
static void ren(u8 *text)
{
    u8 index;
    u8 drive;
    u8 *other = command_fcb + 16; /* 新しい名前（BDOS 23 の FCB の後ろ半分） */
    u8 *rest = skip_spaces(parse_name(text, command_fcb));

    for (index = 0; index < 16; ++index) {
        other[index] = command_fcb[index];
    }
    if (*rest != '=') {
        unknown(text);
        return;
    }
    parse_name(rest + 1, command_fcb);
    drive = command_fcb[FCB_DRIVE];
    if (other[FCB_DRIVE]) {
        if (drive && drive != other[FCB_DRIVE]) {
            unknown(text);
            return;
        }
        drive = other[FCB_DRIVE];
    }
    /* 名前（拡張子の前）が空の名前は、受けない（`REN .TXT=X.COM` で、名前の無いファイルを作らない）。 */
    if (command_fcb[FCB_NAME] == ' ' || other[FCB_NAME] == ' ' || has_wildcard(command_fcb) || has_wildcard(other)) {
        unknown(text);
        return;
    }
    /* 新しい名前のファイルが、もうあるか。 */
    other[FCB_DRIVE] = drive;
    if ((u8)bdos(17, (u16)other) != FAILED) {
        say("File exists");
        return;
    }
    other[FCB_DRIVE] = 0;
    command_fcb[FCB_DRIVE] = drive;
    if (call(23) == FAILED) {
        say(NO_FILE);
    }
}

/*
 * 名前.COM を 0x0100 に読んで、呼ぶ。rest は、コマンドの名前の後ろ（引数）。
 * 0x005C・0x006C に引数の 2 つを FCB の形で、0x0080 に引数の文字（長さ + 文字 + 0）を置く。
 */
static void run(u8 *text, u8 *rest)
{
    u8 *address = TPA_START;
    u8 *from;
    u8 count = 0;

    if (command_fcb[FCB_NAME] == ' ' || command_fcb[FCB_NAME + 8] != ' ' || has_wildcard(command_fcb)) {
        unknown(text);
        return;
    }
    command_fcb[FCB_NAME + 8] = 'C';
    command_fcb[FCB_NAME + 9] = 'O';
    command_fcb[FCB_NAME + 10] = 'M';
    command_fcb[FCB_CURRENT] = 0;
    if (call(15) == FAILED) {
        unknown(text);
        return;
    }
    for (;;) {
        if (address == os_base) {
            /* TPA が埋まった: まだ続きがあれば、入らない。 */
            bdos(26, (u16)DEFAULT_DMA);
            if (!call(20)) {
                say("Bad load");
                return;
            }
            break;
        }
        bdos(26, (u16)address);
        if (call(20)) {
            break;
        }
        address += RECORD_SIZE;
    }
    bdos(26, (u16)DEFAULT_DMA);
    if (address == TPA_START) {
        /* 空のファイル: 何も読んでいない（メモリに残っている、前のプログラムを呼ばない）。 */
        say("Bad load");
        return;
    }
    for (from = rest; *from; ++from) {
        ++count;
        DEFAULT_DMA[count] = *from;
    }
    DEFAULT_DMA[0] = count;
    DEFAULT_DMA[count + 1] = 0;
    rest = parse_name(rest, DEFAULT_FCB);
    parse_name(rest, DEFAULT_FCB2);
    DEFAULT_FCB[FCB_CURRENT] = 0;
    new_line();
    run_program();
}

/* コマンドの名前（command_fcb の 8 文字）が、name（8 文字。空白で埋めてある）か。 */
static u8 is_command(const char *name)
{
    u8 index;

    for (index = 0; index < 8; ++index) {
        if (command_fcb[FCB_NAME + index] != (u8)name[index]) {
            return 0;
        }
    }
    return 1;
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
    /* 組み込みのコマンド（ドライブも拡張子も付けていないとき）。 */
    if (!drive && command_fcb[FCB_NAME + 8] == ' ') {
        if (is_command("DIR     ")) {
            dir(rest);
            return;
        }
        if (is_command("TYPE    ")) {
            type(rest);
            return;
        }
        if (is_command("ERA     ")) {
            era(rest);
            return;
        }
        if (is_command("REN     ")) {
            ren(rest);
            return;
        }
        if (is_command("HELP    ")) {
            /* 後ろに何を書いても、同じ一覧を出す。 */
            say(HELP_TEXT);
            return;
        }
    }
    run(text, rest);
}

void ccp(void)
{
    u8 *text;
    u8 index;
    u8 high;

    for (;;) {
        new_line();
        con_out('A' + current_drive);
        con_out('>');
        line[0] = LINE_MAX;
        read_line(line);
        line[2 + line[1]] = 0;
        high = 0;
        for (index = 2; line[index]; ++index) {
            if (line[index] >= 'a' && line[index] <= 'z') {
                line[index] -= 0x20;
            }
            high |= line[index];
        }
        text = skip_spaces(line + 2);
        if (!*text) {
            continue;
        }
        if (high & 0x80) {
            /*
             * ASCII でない文字のある行は、受けない（BDOS は、名前の上の桁を見ずに比べる。そのまま名前に
             * すると、違う名前に見えて、同じファイルを指す）。
             */
            unknown(text);
            continue;
        }
        execute(text);
    }
}
