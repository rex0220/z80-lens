/* SPDX-License-Identifier: MIT */
/*
 * Z80 Lens DOS: BDOS のファイルの機能（15〜23）。
 *
 * ディスクの形（os.h の定数。8 インチ・片面・単密度）:
 *   予約のトラック 2 本の後ろが、データの領域。1 ブロック = 8 レコード（1 KB）。ブロック 0・1 がディレクトリ
 *   （32 バイトの件が 64 個）。件は、ユーザー番号（0。空きは 0xE5）、名前 8 + 拡張子 3、件の番号（12）、
 *   レコードの数（15）、ブロックの番号 16 個（16〜31）。1 つの件が持てるのは 16 KB で、越える分は次の番号の件。
 *
 * 覚えているもの:
 *   - ディレクトリのレコード 1 つ（dir_buffer）。書き換えたら、ほかのレコードへ移る前と、機能の終わりに書き戻す。
 *   - ドライブごとの、ブロックの割り当てのビット（allocation。ブロック b は、b / 8 バイト目の、上から b % 8 桁目）。
 *     初めてそのドライブを使うときと、ホストがディスクを入れ替えたとき（ステータスの bit7）に、ディレクトリを
 *     読んで作り直す。書いている途中のファイルのブロックは、閉じるまでディレクトリに載らない（CP/M と同じ）。
 *   - ドライブごとの、ディスクの世代（generation）。ホストがディスクを入れ替えたのを BDOS が見つけるたびに
 *     進める。A: は奇数、B: は偶数だけを使う（2 つのドライブの世代が、同じ値にならない）。
 *
 * FCB の中の、BDOS が使う 2 バイト（CP/M の S1・S2 の場所。ディレクトリの件には書かない）:
 *   - FCB_STAMP: 開いた・作ったときの、ディスクの世代。読む・書く・閉じるときに、今の世代と違えば
 *     （= 開いた後に、ホストがディスクを入れ替えた）、Bdos Err: Disk Changed を出してウォームブートする
 *     （FCB のブロックの番号は、前のディスクのもの。信じて読み書きすると、新しいディスクの別のファイルを壊す）。
 *     ドライブの欄が 0 の FCB を開いた後に、今のドライブを替えて使ったときも、同じ文で止まる（世代が、
 *     ドライブごとに違う値なので）。0 の FCB（開かずに、プログラムが自分で作ったもの）は、確かめない。
 *   - FCB_STATE: 開いてから書いていなければ FCB_UNWRITTEN。書いていない FCB を閉じても、ディレクトリは
 *     変えない（同じファイルを開いた別の FCB が書いた中身を、古い中身で上書きしないように）。
 *
 * FCB は、プログラムの持ち物。消した・名前を替えたファイルの FCB や、機能 13 の後の閉じていない FCB で
 * 書くと、ほかのファイルを壊すことがある（CP/M と同じ。プログラムの側の決まり）。
 */
#include "os.h"

#define NOT_FOUND 0xFF
#define FAILED 0xFF

/* 件の番号の上限（241 KB のディスクなので、16 を越えない。壊れた FCB が、番号を回さないように）。 */
#define LAST_EXTENT 31

u8 dir_buffer[RECORD_SIZE];                    /* ディレクトリのレコード 1 つ */
u8 allocation[DRIVE_COUNT * ALLOCATION_BYTES]; /* ブロックの割り当てのビット（ドライブごと） */
u8 generation[DRIVE_COUNT];                    /* ディスクの世代（0 = まだ使っていない。A: は 1・3…255、B: は 2・4…254） */

static u8 logged[DRIVE_COUNT];     /* 割り当てのビットを作ってあるか */
static u8 active_drive;            /* 今の機能が使っているドライブ */
static u8 *bitmap;                 /* そのドライブの、割り当てのビット */
static u8 dir_loaded;              /* dir_buffer にあるレコード + 1（0 = 無い） */
static u8 dir_dirty;               /* dir_buffer を書き換えたか */
static u8 *found;                  /* 最後に見つけた件（dir_buffer の中） */

static u8 *search_fcb; /* 機能 17 が受け取った FCB（18 が続きを探す） */
static u8 search_drive;
static u8 search_next; /* 次に見る件 */

/* ---- セクタの読み書き ---- */

static void bad_sector(void)
{
    dir_dirty = 0;
    print("\r\nBdos Err: Bad Sector\r\n");
    warm_boot();
}

/* データの領域の record 番目のレコードの、トラックとセクタを選ぶ。 */
static void locate(u16 record)
{
    u8 track = RESERVED_TRACKS;

    while (record >= SECTORS_PER_TRACK) {
        record -= SECTORS_PER_TRACK;
        ++track;
    }
    disk_set_track(track);
    disk_set_sector(skew_table[(u8)record]);
}

static void read_record(u16 record, u8 *address)
{
    locate(record);
    if (disk_read(address)) {
        bad_sector();
    }
}

static void write_record(u16 record, u8 *address)
{
    locate(record);
    if (disk_write(address)) {
        bad_sector();
    }
}

/* ブロック block の、index 番目（0〜7）のレコード。 */
static u16 block_record(u8 block, u8 index)
{
    return ((u16)block << 3) + (index & 7);
}

/* ---- ディレクトリ ---- */

static void dir_flush(void)
{
    if (dir_dirty) {
        dir_dirty = 0;
        write_record(dir_loaded - 1, dir_buffer);
    }
}

/* index 番目（0〜63）の件。要るレコードを dir_buffer に読む。 */
static u8 *dir_entry(u8 index)
{
    u8 record = (index >> 2) + 1;

    if (dir_loaded != record) {
        dir_flush();
        dir_loaded = 0;
        read_record(record - 1, dir_buffer);
        dir_loaded = record;
    }
    return dir_buffer + ((index & 3) << 5);
}

/* ---- ブロックの割り当て ---- */

static u8 block_mask(u8 block)
{
    return 0x80 >> (block & 7);
}

/* ファイルのブロックの番号として正しいか（ディレクトリのブロックと、範囲の外は、違う）。 */
static u8 is_file_block(u8 block)
{
    return block >= DIRECTORY_BLOCKS && block < BLOCK_COUNT;
}

/* 空いているブロックを 1 つ取る（番号の小さい方から）。無ければ 0。 */
static u8 allocate(void)
{
    u8 block;
    u8 *cell;

    for (block = DIRECTORY_BLOCKS; block < BLOCK_COUNT; ++block) {
        cell = bitmap + (block >> 3);
        if (*cell == 0xFF) {
            block |= 7;
            continue;
        }
        if (!(*cell & block_mask(block))) {
            *cell |= block_mask(block);
            return block;
        }
    }
    return 0;
}

/*
 * ドライブのディスクの世代を、次へ進める。A: は 1・3…255 の次が 1、B: は 2・4…254 の次が 2。
 * 2 つのドライブの世代が同じ値にならないので、片方のドライブで開いた FCB を、もう片方のドライブで使うと、
 * check_fcb が止める。0 は使わない（FCB の「付けていない」）。
 */
static void advance_generation(u8 drive)
{
    u8 next = generation[drive] + 2;

    /* 2 以下になるのは、初めて（0 + 2）と、端を越えたとき（255 + 2 = 1、254 + 2 = 0）: 最初の値から。 */
    if (next <= 2) {
        next = drive + 1;
    }
    generation[drive] = next;
}

/* 選んであるドライブのディレクトリを読んで、割り当てのビットを作り直す。 */
static void login(void)
{
    u8 index;
    u8 slot;
    u8 block;
    const u8 *entry;

    dir_loaded = 0;
    dir_dirty = 0;
    bitmap[0] = 0xC0; /* ディレクトリのブロック 0・1 */
    for (index = 1; index < ALLOCATION_BYTES; ++index) {
        bitmap[index] = 0;
    }
    for (index = 0; index < DIRECTORY_ENTRIES; ++index) {
        entry = dir_entry(index);
        if (entry[0] == EMPTY) {
            continue;
        }
        /* どのユーザー番号の件のブロックも、使っているものとして数える。 */
        for (slot = FCB_BLOCKS; slot < ENTRY_SIZE; ++slot) {
            block = entry[slot];
            if (is_file_block(block)) {
                bitmap[block >> 3] |= block_mask(block);
            }
        }
    }
    /* 初めて使うドライブ（入れ替えの印が立っていなくても、世代を付ける）。 */
    if (!generation[active_drive]) {
        advance_generation(active_drive);
    }
    logged[active_drive] = 1;
}

/* ---- ドライブを選ぶ ---- */

static void use_drive(u8 drive)
{
    if (drive >= DRIVE_COUNT) {
        select_error();
    }
    if (drive != active_drive) {
        dir_loaded = 0;
    }
    active_drive = drive;
    bitmap = drive ? allocation + ALLOCATION_BYTES : allocation;
    disk_select(drive);
    if (disk_changed()) {
        /*
         * ホストがディスクを入れ替えた: 前のディスクで開いた FCB は、もう使えない。
         * 印は、見たときだけ、ディレクトリを読む前に消す（見ていない印を消すと、その入れ替えに気づけない。
         * 読んでいる間にまた入れ替わったら、印が残り、次の機能で、もう一度作り直す）。
         */
        disk_acknowledge();
        advance_generation(drive);
        logged[drive] = 0;
    }
    if (!logged[drive]) {
        login();
    }
}

/*
 * 読む・書く・閉じる FCB が、今のドライブの、今のディスクで開いたものか。開いた後にホストがディスクを
 * 入れ替えていたら（または、別のドライブで開いた FCB なら）、文を出してウォームブート（戻らない）。
 * use_drive の後に呼ぶ。
 */
static void check_fcb(const u8 *fcb)
{
    if (fcb[FCB_STAMP] && fcb[FCB_STAMP] != generation[active_drive]) {
        dir_dirty = 0;
        print("\r\nBdos Err: Disk Changed\r\n");
        warm_boot();
    }
}

/* FCB の先頭のバイト（0 = 今のドライブ、1 = A:、2 = B:）から、ドライブ。 */
static u8 fcb_drive(const u8 *fcb)
{
    return fcb[FCB_DRIVE] ? fcb[FCB_DRIVE] - 1 : current_drive;
}

/* ---- 件を探す ---- */

static u8 has_wildcard(const u8 *name)
{
    u8 index;

    for (index = 0; index < NAME_LENGTH; ++index) {
        if (name[index] == '?') {
            return 1;
        }
    }
    return 0;
}

/* 件（ユーザー番号 0）の名前が、FCB の名前に合うか。`?` は、どの文字にも合う。上の桁（属性）は見ない。 */
static u8 matches(const u8 *fcb, const u8 *entry)
{
    u8 index;

    if (entry[0]) {
        return 0;
    }
    for (index = FCB_NAME; index <= NAME_LENGTH; ++index) {
        if (fcb[index] != '?' && ((fcb[index] ^ entry[index]) & 0x7F)) {
            return 0;
        }
    }
    return 1;
}

/*
 * start 番目から、名前の合う件を探す。any_extent でなければ、件の番号も同じもの。
 * 見つけた件の番号（0〜63）を返し、found がその件を指す。無ければ NOT_FOUND。
 */
static u8 find(const u8 *fcb, u8 start, u8 any_extent)
{
    u8 index;

    for (index = start; index < DIRECTORY_ENTRIES; ++index) {
        found = dir_entry(index);
        if (matches(fcb, found) && (any_extent || found[FCB_EXTENT] == fcb[FCB_EXTENT])) {
            return index;
        }
    }
    return NOT_FOUND;
}

/* 空いている件を探す（番号の小さい方から）。 */
static u8 find_free(void)
{
    u8 index;

    for (index = 0; index < DIRECTORY_ENTRIES; ++index) {
        found = dir_entry(index);
        if (found[0] == EMPTY) {
            return index;
        }
    }
    return NOT_FOUND;
}

/* found の件の中身（名前から後ろ）を、FCB に写す。FCB は、今のディスクで開いた・まだ書いていないものになる。 */
static void load_entry(u8 *fcb)
{
    u8 slot;

    for (slot = FCB_NAME; slot < ENTRY_SIZE; ++slot) {
        fcb[slot] = found[slot];
    }
    fcb[FCB_STAMP] = generation[active_drive];
    fcb[FCB_STATE] = FCB_UNWRITTEN;
}

/*
 * FCB のレコードの数・ブロックを、found の件（find で見つけた、同じ名前・同じ番号の件）に写す。
 * 書いていない FCB なら、何もしない。FCB の中の BDOS が使う 2 バイトは、件に書かない。
 */
static void store_entry(const u8 *fcb)
{
    u8 slot;

    if (fcb[FCB_STATE] & FCB_UNWRITTEN) {
        return;
    }
    for (slot = FCB_RECORDS; slot < ENTRY_SIZE; ++slot) {
        found[slot] = fcb[slot];
    }
    dir_dirty = 1;
}

/*
 * FCB の名前と件の番号で、空の件（レコード 0、ブロック無し）を found に作る。FCB の側も空にする
 * （今のディスクで作った・書いたものになる: 閉じると、件に書く）。
 */
static void new_entry(u8 *fcb)
{
    u8 slot;

    for (slot = FCB_EXTENT + 1; slot < ENTRY_SIZE; ++slot) {
        fcb[slot] = 0;
    }
    found[0] = 0;
    for (slot = FCB_NAME; slot < ENTRY_SIZE; ++slot) {
        found[slot] = fcb[slot];
    }
    dir_dirty = 1;
    fcb[FCB_STAMP] = generation[active_drive];
}

/* ---- BDOS の機能 ---- */

/* 機能 13 とウォームブート: 覚えているものを捨てる（次に使うときに、ディスクから作り直す）。 */
void disk_reset(void)
{
    logged[0] = 0;
    logged[1] = 0;
    dir_loaded = 0;
    dir_dirty = 0;
    search_fcb = 0;
}

/* 機能 15: 開く。件の中身を FCB に写す。戻りは 0〜3、無ければ 0xFF。 */
u8 file_open(u8 *fcb)
{
    u8 index;

    use_drive(fcb_drive(fcb));
    index = find(fcb, 0, 0);
    if (index == NOT_FOUND) {
        return FAILED;
    }
    load_entry(fcb);
    return index & 3;
}

/*
 * 機能 16: 閉じる。書いた FCB なら、中身をディレクトリの件に書く（書いていなければ、件はそのまま）。
 * 戻りは 0〜3、件が無ければ 0xFF。
 */
u8 file_close(u8 *fcb)
{
    u8 index;

    use_drive(fcb_drive(fcb));
    check_fcb(fcb);
    index = find(fcb, 0, 0);
    if (index == NOT_FOUND) {
        return FAILED;
    }
    store_entry(fcb);
    dir_flush();
    return index & 3;
}

/* 機能 17・18 の中身: search_next 番目から探し、見つけた件のあるレコードを DMA に写す。 */
static u8 search(void)
{
    u8 index;
    u8 offset;

    use_drive(search_drive);
    index = find(search_fcb, search_next, search_fcb[FCB_EXTENT] == '?');
    if (index == NOT_FOUND) {
        search_next = DIRECTORY_ENTRIES;
        return FAILED;
    }
    search_next = index + 1;
    for (offset = 0; offset < RECORD_SIZE; ++offset) {
        dma[offset] = dir_buffer[offset];
    }
    return index & 3;
}

/* 機能 17: 最初の件を探す。戻りは、DMA の中の何件目か（0〜3）。無ければ 0xFF。 */
u8 file_search_first(u8 *fcb)
{
    search_fcb = fcb;
    search_drive = fcb_drive(fcb);
    search_next = 0;
    return search();
}

/* 機能 18: 次の件を探す。 */
u8 file_search_next(void)
{
    if (!search_fcb) {
        return FAILED;
    }
    return search();
}

/* 機能 19: 消す（`?` を使える。どの番号の件も）。1 つでも消せば 0、無ければ 0xFF。 */
u8 file_delete(u8 *fcb)
{
    u8 index = 0;
    u8 slot;
    u8 block;
    u8 result = FAILED;

    use_drive(fcb_drive(fcb));
    for (;;) {
        index = find(fcb, index, 1);
        if (index == NOT_FOUND) {
            break;
        }
        for (slot = FCB_BLOCKS; slot < ENTRY_SIZE; ++slot) {
            block = found[slot];
            if (is_file_block(block)) {
                bitmap[block >> 3] &= ~block_mask(block);
            }
        }
        found[0] = EMPTY;
        dir_dirty = 1;
        result = 0;
        ++index;
    }
    dir_flush();
    return result;
}

/* 機能 20: 次のレコードを DMA に読む。0 = 読めた、1 = 終わり。 */
u8 file_read(u8 *fcb)
{
    u8 current;
    u8 block;

    use_drive(fcb_drive(fcb));
    check_fcb(fcb);
    current = fcb[FCB_CURRENT];
    if (current >= RECORDS_PER_EXTENT) {
        /* この件は読み終えた: 次の番号の件へ。 */
        ++fcb[FCB_EXTENT];
        if (find(fcb, 0, 0) == NOT_FOUND) {
            --fcb[FCB_EXTENT];
            return 1;
        }
        load_entry(fcb);
        current = 0;
        fcb[FCB_CURRENT] = 0;
    }
    if (current >= fcb[FCB_RECORDS]) {
        return 1;
    }
    block = fcb[FCB_BLOCKS + (current >> 3)];
    if (!block) {
        return 1;
    }
    if (!is_file_block(block)) {
        /* 壊れた件: ディレクトリのブロックや、範囲の外を、ファイルとして読まない。 */
        bad_sector();
    }
    read_record(block_record(block, current), dma);
    fcb[FCB_CURRENT] = current + 1;
    return 0;
}

/* 機能 21: DMA の 1 レコードを、次の位置に書く。0 = 書けた、1 = ディレクトリがいっぱい、2 = ディスクがいっぱい。 */
u8 file_write(u8 *fcb)
{
    u8 current;
    u8 slot;
    u8 block;

    use_drive(fcb_drive(fcb));
    check_fcb(fcb);
    current = fcb[FCB_CURRENT];
    if (current >= RECORDS_PER_EXTENT) {
        /* この件はいっぱい: ディレクトリに書いて、次の番号の件へ（あれば続きに、無ければ作る）。 */
        if (fcb[FCB_EXTENT] >= LAST_EXTENT || find(fcb, 0, 0) == NOT_FOUND) {
            return 1;
        }
        store_entry(fcb);
        ++fcb[FCB_EXTENT];
        if (find(fcb, 0, 0) != NOT_FOUND) {
            load_entry(fcb);
        } else if (find_free() != NOT_FOUND) {
            new_entry(fcb);
        } else {
            --fcb[FCB_EXTENT];
            dir_flush();
            return 1;
        }
        dir_flush();
        current = 0;
        fcb[FCB_CURRENT] = 0;
    }
    slot = FCB_BLOCKS + (current >> 3);
    block = fcb[slot];
    if (!block) {
        block = allocate();
        if (!block) {
            return 2;
        }
        fcb[slot] = block;
    } else if (!is_file_block(block)) {
        /* 壊れた件: ディレクトリのブロックや、範囲の外へ、ファイルとして書かない。 */
        bad_sector();
    }
    fcb[FCB_STATE] = 0;
    write_record(block_record(block, current), dma);
    ++current;
    fcb[FCB_CURRENT] = current;
    if (current > fcb[FCB_RECORDS]) {
        fcb[FCB_RECORDS] = current;
    }
    return 0;
}

/* 機能 22: 作る（空の件を 1 つ）。戻りは 0〜3。名前に `?` があるか、ディレクトリがいっぱいなら 0xFF。 */
u8 file_make(u8 *fcb)
{
    u8 index;

    use_drive(fcb_drive(fcb));
    if (has_wildcard(fcb + FCB_NAME) || fcb[FCB_EXTENT] > LAST_EXTENT) {
        return FAILED;
    }
    index = find_free();
    if (index == NOT_FOUND) {
        return FAILED;
    }
    new_entry(fcb);
    dir_flush();
    return index & 3;
}

/* 機能 23: 名前を替える（FCB の 1〜11 が今の名前、17〜27 が新しい名前）。0 = 替えた、0xFF = 無い・`?` がある。 */
u8 file_rename(u8 *fcb)
{
    u8 index = 0;
    u8 slot;
    u8 result = FAILED;

    use_drive(fcb_drive(fcb));
    if (has_wildcard(fcb + FCB_NAME) || has_wildcard(fcb + 16 + FCB_NAME)) {
        return FAILED;
    }
    for (;;) {
        index = find(fcb, index, 1);
        if (index == NOT_FOUND) {
            break;
        }
        for (slot = FCB_NAME; slot <= NAME_LENGTH; ++slot) {
            found[slot] = fcb[16 + slot];
        }
        dir_dirty = 1;
        result = 0;
        ++index;
    }
    dir_flush();
    return result;
}
