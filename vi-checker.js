/* =====================================================================
 * vi-checker.js — Bộ kiểm tra chính tả & từ loại Tiếng Việt Tiểu học
 * Tầng 1: Luật cấu trúc âm tiết & thanh điệu chuẩn Tiếng Việt
 * Tầng 2: Lỗi chính tả theo ngữ cảnh (s/x, l/n, tr/ch, d/gi/r, hỏi/ngã, c/t)
 * Tầng 3: Nhận diện Danh từ / Động từ / Tính từ kèm ngữ cảnh câu
 * ===================================================================== */
(function (global) {
    'use strict';

    // 1. Tập hợp toàn bộ vần chuẩn Tiếng Việt (đã bỏ dấu thanh, giữ dấu mũ/móc)
    const VALID_RHYMES = new Set([
        'a','ac','ach','ai','am','an','ang','anh','ao','ap','at','au','ay',
        'ăc','ăm','ăn','ăng','ăp','ăt',
        'âc','âm','ân','âng','âp','ât','âu','ây',
        'e','ec','em','en','eng','eo','ep','et',
        'ê','êch','êm','ên','ênh','êp','êt','êu',
        'i','ia','ich','iêc','iêm','iên','iêng','iêp','iêt','iêu','im','in','inh','ip','it','iu',
        'o','oa','oac','oach','oai','oam','oan','oang','oanh','oao','oap','oat','oay',
        'oăc','oăm','oăn','oăng','oăp','oăt',
        'oc','oe','oec','oem','oen','oeng','oeo','oet','oi','om','on','ong','op','ot',
        'ô','ôc','ôi','ôm','ôn','ông','ôp','ôt',
        'ơ','ơi','ơm','ơn','ơp','ơt',
        'u','ua','uân','uâng','uât','uây','uc','uê','uêch','uên','uênh','uêt','uêu',
        'ui','um','un','ung','uôc','uôi','uôm','uôn','uông','uôt','uơ','up','ut',
        'uy','uya','uych','uyên','uyêt','uyn','uynh','uyp','uyt','uyu',
        'ư','ưa','ưc','ươc','ươi','ươm','ươn','ương','ươp','ươt','ươu','ưi','ưm','ưn','ưng','ưp','ưt','ưu',
        'y','yêm','yên','yêt','yêu'
    ]);

    // Từ mượn / đơn vị phổ biến cấp Tiểu học (không báo lỗi)
    const LOAN_WHITELIST = new Set([
        'tivi','video','radio','karaoke','piano','internet','email','zalo','km','cm','mm','dm','kg','mg','ml','ok'
    ]);

    // Bản đồ bỏ dấu thanh (giữ nguyên ă, â, ê, ô, ơ, ư) và xác định loại thanh
    const TONE_MAP = {
        'à':['a',2],'á':['a',1],'ả':['a',3],'ã':['a',4],'ạ':['a',5],
        'ằ':['ă',2],'ắ':['ă',1],'ẳ':['ă',3],'ẵ':['ă',4],'ặ':['ă',5],
        'ầ':['â',2],'ấ':['â',1],'ẩ':['â',3],'ẫ':['â',4],'ậ':['â',5],
        'è':['e',2],'é':['e',1],'ẻ':['e',3],'ẽ':['e',4],'ẹ':['e',5],
        'ề':['ê',2],'ế':['ê',1],'ể':['ê',3],'ễ':['ê',4],'ệ':['ê',5],
        'ì':['i',2],'í':['i',1],'ỉ':['i',3],'ĩ':['i',4],'ị':['i',5],
        'ò':['o',2],'ó':['o',1],'ỏ':['o',3],'õ':['o',4],'ọ':['o',5],
        'ồ':['ô',2],'ố':['ô',1],'ổ':['ô',3],'ỗ':['ô',4],'ộ':['ô',5],
        'ờ':['ơ',2],'ớ':['ơ',1],'ở':['ơ',3],'ỡ':['ơ',4],'ợ':['ơ',5],
        'ù':['u',2],'ú':['u',1],'ủ':['u',3],'ũ':['u',4],'ụ':['u',5],
        'ừ':['ư',2],'ứ':['ư',1],'ử':['ư',3],'ữ':['ư',4],'ự':['ư',5],
        'ỳ':['y',2],'ý':['y',1],'ỷ':['y',3],'ỹ':['y',4],'ỵ':['y',5]
    };
    // 0: ngang, 1: sắc, 2: huyền, 3: hỏi, 4: ngã, 5: nặng

    function analyzeTones(wordLower) {
        let tone = 0, toneCount = 0, base = '';
        for (const ch of wordLower) {
            if (TONE_MAP[ch]) {
                tone = TONE_MAP[ch][1];
                toneCount++;
                base += TONE_MAP[ch][0];
            } else {
                base += ch;
            }
        }
        return { base, tone, toneCount };
    }

    function checkStopCodaTone(rhymeBase, tone) {
        if (/(ch|[ptc])$/.test(rhymeBase)) {
            return tone === 1 || tone === 5; // vần tắc chỉ đi với thanh sắc hoặc nặng
        }
        return true;
    }

    // Kiểm tra 1 âm tiết đơn theo luật ngữ âm Tiếng Việt (Tầng 1)
    function validateSyllable(rawToken) {
        const w = String(rawToken || '').normalize('NFC').trim();
        if (!w || /^[\d.,/%°º-]+$/.test(w)) return { ok: true };
        if (w.includes('-')) return { ok: true }; // bỏ qua tên phiên âm nước ngoài (Xi-ôn-cốp-xki, Ta-nhi-a...)

        const low = w.toLowerCase();
        if (LOAN_WHITELIST.has(low)) return { ok: true };

        // Chứa chữ cái không thuộc bảng chữ cái Tiếng Việt (f, j, w, z)
        if (/[fjwz]/.test(low)) {
            return { ok: false, reason: 'Chứa ký tự không có trong tiếng Việt (có thể gõ sót phím Telex).' };
        }
        if (/[^a-zàáảãạăằắẳẵặâầấẩẫậđèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵ]/.test(low)) {
            return { ok: true };
        }

        const { base, tone, toneCount } = analyzeTones(low);
        if (toneCount > 1) {
            return { ok: false, reason: 'Một tiếng chỉ được có tối đa 1 dấu thanh.' };
        }

        // Trường hợp phụ âm đầu đặc biệt: gi
        if (base.startsWith('gi') && base.length >= 2) {
            const rest1 = base.slice(2); // "giúp" -> "up", "giặt" -> "ăt"
            const rest2 = base.slice(1); // "gì" -> "i", "giếng" -> "iêng"
            const ok1 = rest1 && VALID_RHYMES.has(rest1) && checkStopCodaTone(rest1, tone);
            const ok2 = rest2 && VALID_RHYMES.has(rest2) && checkStopCodaTone(rest2, tone);
            if (ok1 || ok2) return { ok: true };
            return { ok: false, reason: 'Tiếng viết sai vần hoặc sai dấu thanh.' };
        }

        // Trường hợp phụ âm đầu đặc biệt: qu
        if (base.startsWith('qu')) {
            const rest1 = base.slice(2); // "quả" -> "a", "quanh" -> "anh"
            const rest2 = base.slice(1); // "quýt" -> "uyt", "quỳnh" -> "uynh", "quỵu" -> "uyu"
            const ok1 = rest1 && VALID_RHYMES.has(rest1) && checkStopCodaTone(rest1, tone);
            const ok2 = rest2 && VALID_RHYMES.has(rest2) && checkStopCodaTone(rest2, tone);
            if (ok1 || ok2) return { ok: true };
            return { ok: false, reason: 'Tiếng viết sai cấu trúc vần sau "qu".' };
        }
        if (base.startsWith('q')) {
            return { ok: false, reason: 'Âm "q" luôn phải đi kèm chữ "u" (qu).' };
        }

        // Tách phụ âm đầu chuẩn
        const m = base.match(/^(ngh|ng|nh|ch|tr|th|ph|kh|gh|[bcdfghklmnprstvxdđ])?(.*)$/);
        const onset = (m && m[1]) || '';
        const rhyme = (m && m[2]) || '';

        if (!rhyme || !VALID_RHYMES.has(rhyme)) {
            return { ok: false, reason: 'Vần không có trong tiếng Việt (kiểm tra lại lỗi gõ phím hoặc chính tả).' };
        }

        // Luật chính tả cố định c/k, g/gh, ng/ngh
        const frontVowel = /^[eêiy]/.test(rhyme);
        if (onset === 'k' && !frontVowel) {
            return { ok: false, reason: 'Sai luật c/k: "k" chỉ đứng trước e, ê, i, y (nên dùng "c").' };
        }
        if (onset === 'c' && frontVowel) {
            return { ok: false, reason: 'Sai luật c/k: trước e, ê, i cần dùng "k" thay vì "c".' };
        }
        if (onset === 'gh' && !/^[eêi]/.test(rhyme)) {
            return { ok: false, reason: 'Sai luật g/gh: "gh" chỉ đứng trước e, ê, i (nên dùng "g").' };
        }
        if (onset === 'g' && /^[eê]/.test(rhyme)) {
            return { ok: false, reason: 'Sai luật g/gh: trước e, ê phải dùng "gh" thay vì "g".' };
        }
        if (onset === 'ngh' && !/^[eêi]/.test(rhyme)) {
            return { ok: false, reason: 'Sai luật ng/ngh: "ngh" chỉ đứng trước e, ê, i (nên dùng "ng").' };
        }
        if (onset === 'ng' && /^[eêi]/.test(rhyme)) {
            return { ok: false, reason: 'Sai luật ng/ngh: trước e, ê, i phải dùng "ngh" thay vì "ng".' };
        }

        if (!checkStopCodaTone(rhyme, tone)) {
            return { ok: false, reason: 'Vần kết thúc bằng p, t, c, ch chỉ đi với thanh sắc hoặc nặng.' };
        }

        return { ok: true };
    }

    // 2. Bộ quy tắc chính tả ngữ cảnh phổ biến cấp Tiểu học (Tầng 2)
    // Cấu trúc: [cụm từ sai (chữ thường), cụm từ đúng, giải thích ngắn cho học sinh]
    const CONTEXT_SPELLING_RULES = [
        // --- Nhầm s / x ---
        ['sách đồ', 'xách đồ', 'Nhầm s/x: "xách" là cầm mang đồ vật, còn "sách" là quyển sách.'],
        ['sách nước', 'xách nước', 'Nhầm s/x: hành động cầm mang là "xách nước".'],
        ['sách túi', 'xách túi', 'Nhầm s/x: hành động cầm mang là "xách túi".'],
        ['sách cặp', 'xách cặp', 'Nhầm s/x: hành động cầm mang là "xách cặp".'],
        ['sách giỏ', 'xách giỏ', 'Nhầm s/x: hành động cầm mang là "xách giỏ".'],
        ['sách làn', 'xách làn', 'Nhầm s/x: hành động cầm mang là "xách làn".'],
        ['sách rau', 'xách rau', 'Nhầm s/x: hành động cầm mang là "xách rau".'],
        ['sách hàng', 'xách hàng', 'Nhầm s/x: hành động cầm mang là "xách hàng".'],
        ['sách giúp', 'xách giúp', 'Nhầm s/x: hành động cầm mang là "xách giúp".'],
        ['xắp xếp', 'sắp xếp', 'Nhầm s/x: viết đúng là "sắp xếp".'],
        ['xắp sửa', 'sắp sửa', 'Nhầm s/x: viết đúng là "sắp sửa".'],
        ['xạch sẽ', 'sạch sẽ', 'Nhầm s/x: viết đúng là "sạch sẽ".'],
        ['xạch sẻ', 'sạch sẽ', 'Nhầm s/x và hỏi/ngã: viết đúng là "sạch sẽ".'],
        ['sạch sẻ', 'sạch sẽ', 'Nhầm thanh hỏi/ngã: viết đúng là "sạch sẽ".'],
        ['suất sắc', 'xuất sắc', 'Nhầm s/x: viết đúng là "xuất sắc".'],
        ['suất hiện', 'xuất hiện', 'Nhầm s/x: viết đúng là "xuất hiện".'],
        ['xung sướng', 'sung sướng', 'Nhầm s/x: viết đúng là "sung sướng".'],
        ['sung quanh', 'xung quanh', 'Nhầm s/x: viết đúng là "xung quanh".'],
        ['xân trường', 'sân trường', 'Nhầm s/x: viết đúng là "sân trường".'],
        ['xân nhà', 'sân nhà', 'Nhầm s/x: viết đúng là "sân nhà".'],
        ['xáng sớm', 'sáng sớm', 'Nhầm s/x: viết đúng là "sáng sớm".'],
        ['xôi nổi', 'sôi nổi', 'Nhầm s/x: viết đúng là "sôi nổi".'],
        ['xinh sống', 'sinh sống', 'Nhầm s/x: viết đúng là "sinh sống".'],
        ['sao xuyến', 'xao xuyến', 'Nhầm s/x: viết đúng là "xao xuyến".'],
        ['sây dựng', 'xây dựng', 'Nhầm s/x: viết đúng là "xây dựng".'],
        ['chia sẽ', 'chia sẻ', 'Nhầm thanh hỏi/ngã: viết đúng là "chia sẻ".'],
        ['súc đất', 'xúc đất', 'Nhầm s/x: viết đúng là "xúc đất".'],
        ['súc cơm', 'xúc cơm', 'Nhầm s/x: viết đúng là "xúc cơm".'],
        ['dòng xông', 'dòng sông', 'Nhầm s/x: viết đúng là "dòng sông".'],
        ['bờ xông', 'bờ sông', 'Nhầm s/x: viết đúng là "bờ sông".'],
        ['sếp hàng', 'xếp hàng', 'Nhầm s/x: viết đúng là "xếp hàng".'],
        ['sếp quần áo', 'xếp quần áo', 'Nhầm s/x: viết đúng là "xếp quần áo".'],
        ['sếp sách', 'xếp sách', 'Nhầm s/x: viết đúng là "xếp sách".'],
        ['sếp đồ', 'xếp đồ', 'Nhầm s/x: viết đúng là "xếp đồ".'],
        ['màu sanh', 'màu xanh', 'Nhầm s/x: viết đúng là "màu xanh".'],
        ['sanh biếc', 'xanh biếc', 'Nhầm s/x: viết đúng là "xanh biếc".'],
        ['sanh mướt', 'xanh mướt', 'Nhầm s/x: viết đúng là "xanh mướt".'],
        ['xinh sắn', 'xinh xắn', 'Nhầm s/x: viết đúng là "xinh xắn".'],
        ['sinh xắn', 'xinh xắn', 'Nhầm s/x: viết đúng là "xinh xắn".'],
        ['xẵn sàng', 'sẵn sàng', 'Nhầm s/x: viết đúng là "sẵn sàng".'],
        ['sẳn sàng', 'sẵn sàng', 'Nhầm hỏi/ngã: viết đúng là "sẵn sàng".'],

        // --- Nhầm l / n ---
        ['lấu cơm', 'nấu cơm', 'Nhầm l/n: viết đúng là "nấu cơm".'],
        ['lấu ăn', 'nấu ăn', 'Nhầm l/n: viết đúng là "nấu ăn".'],
        ['lấu canh', 'nấu canh', 'Nhầm l/n: viết đúng là "nấu canh".'],
        ['nàm việc', 'làm việc', 'Nhầm l/n: viết đúng là "làm việc".'],
        ['nàm bài', 'làm bài', 'Nhầm l/n: viết đúng là "làm bài".'],
        ['nàm giúp', 'làm giúp', 'Nhầm l/n: viết đúng là "làm giúp".'],
        ['nớp học', 'lớp học', 'Nhầm l/n: viết đúng là "lớp học".'],
        ['cả nớp', 'cả lớp', 'Nhầm l/n: viết đúng là "cả lớp".'],
        ['nắng nghe', 'lắng nghe', 'Nhầm l/n: viết đúng là "lắng nghe".'],
        ['nặng lẽ', 'lặng lẽ', 'Nhầm l/n: viết đúng là "lặng lẽ".'],
        ['lặng nề', 'nặng nề', 'Nhầm l/n: viết đúng là "nặng nề".'],
        ['lỗi buồn', 'nỗi buồn', 'Nhầm l/n: viết đúng là "nỗi buồn".'],
        ['lỗi nhớ', 'nỗi nhớ', 'Nhầm l/n: viết đúng là "nỗi nhớ".'],
        ['nỗi lầm', 'lỗi lầm', 'Nhầm l/n: viết đúng là "lỗi lầm".'],
        ['nời nói', 'lời nói', 'Nhầm l/n: viết đúng là "lời nói".'],
        ['trả nời', 'trả lời', 'Nhầm l/n: viết đúng là "trả lời".'],
        ['nâu nhà', 'lau nhà', 'Nhầm l/n: viết đúng là "lau nhà".'],
        ['nâu bàn', 'lau bàn', 'Nhầm l/n: viết đúng là "lau bàn".'],
        ['nâu bảng', 'lau bảng', 'Nhầm l/n: viết đúng là "lau bảng".'],
        ['uống lước', 'uống nước', 'Nhầm l/n: viết đúng là "uống nước".'],
        ['tưới lước', 'tưới nước', 'Nhầm l/n: viết đúng là "tưới nước".'],
        ['lước ngọt', 'nước ngọt', 'Nhầm l/n: viết đúng là "nước ngọt".'],
        ['nên lớp', 'lên lớp', 'Nhầm l/n: viết đúng là "lên lớp".'],
        ['đọc nên', 'đọc lên', 'Nhầm l/n: viết đúng là "đọc lên".'],

        // --- Nhầm tr / ch ---
        ['trăm chỉ', 'chăm chỉ', 'Nhầm tr/ch: viết đúng là "chăm chỉ".'],
        ['trăm sóc', 'chăm sóc', 'Nhầm tr/ch: viết đúng là "chăm sóc".'],
        ['trăm ngoan', 'chăm ngoan', 'Nhầm tr/ch: viết đúng là "chăm ngoan".'],
        ['chồng cây', 'trồng cây', 'Nhầm tr/ch: viết đúng là "trồng cây".'],
        ['chồng hoa', 'trồng hoa', 'Nhầm tr/ch: viết đúng là "trồng hoa".'],
        ['chồng rau', 'trồng rau', 'Nhầm tr/ch: viết đúng là "trồng rau".'],
        ['buổi chưa', 'buổi trưa', 'Nhầm tr/ch: viết đúng là "buổi trưa".'],
        ['ăn chưa', 'ăn trưa', 'Nhầm tr/ch: viết đúng là "ăn trưa".'],
        ['nghỉ chưa', 'nghỉ trưa', 'Nhầm tr/ch: viết đúng là "nghỉ trưa".'],
        ['chong xanh', 'trong xanh', 'Nhầm tr/ch: viết đúng là "trong xanh".'],
        ['chong vắt', 'trong vắt', 'Nhầm tr/ch: viết đúng là "trong vắt".'],
        ['chong veo', 'trong veo', 'Nhầm tr/ch: viết đúng là "trong veo".'],
        ['chường học', 'trường học', 'Nhầm tr/ch: viết đúng là "trường học".'],
        ['đến chường', 'đến trường', 'Nhầm tr/ch: viết đúng là "đến trường".'],
        ['sân chường', 'sân trường', 'Nhầm tr/ch: viết đúng là "sân trường".'],
        ['chả lời', 'trả lời', 'Nhầm tr/ch: viết đúng là "trả lời".'],
        ['chò chuyện', 'trò chuyện', 'Nhầm tr/ch: viết đúng là "trò chuyện".'],
        ['trơi đùa', 'chơi đùa', 'Nhầm tr/ch: viết đúng là "chơi đùa".'],
        ['trú ý', 'chú ý', 'Nhầm tr/ch: viết đúng là "chú ý".'],
        ['trung tay', 'chung tay', 'Nhầm tr/ch: viết đúng là "chung tay".'],
        ['bầu chơi', 'bầu trời', 'Nhầm tr/ch: viết đúng là "bầu trời".'],
        ['mặt chơi', 'mặt trời', 'Nhầm tr/ch: viết đúng là "mặt trời".'],
        ['chân chọng', 'trân trọng', 'Nhầm tr/ch: viết đúng là "trân trọng".'],
        ['chở nên', 'trở nên', 'Nhầm tr/ch: viết đúng là "trở nên".'],
        ['câu truyện', 'câu chuyện', 'Nhầm tr/ch: "câu chuyện" (ch), còn tác phẩm in thành sách là "truyện" (tr).'],
        ['kể truyện', 'kể chuyện', 'Nhầm tr/ch: viết đúng là "kể chuyện".'],
        ['đọc chuyện', 'đọc truyện', 'Nhầm tr/ch: viết đúng là "đọc truyện".'],
        ['quyển chuyện', 'quyển truyện', 'Nhầm tr/ch: viết đúng là "quyển truyện".'],

        // --- Nhầm d / gi / r ---
        ['rúp mẹ', 'giúp mẹ', 'Nhầm d/gi/r: viết đúng là "giúp mẹ".'],
        ['dúp mẹ', 'giúp mẹ', 'Nhầm d/gi/r: viết đúng là "giúp mẹ".'],
        ['rúp đỡ', 'giúp đỡ', 'Nhầm d/gi/r: viết đúng là "giúp đỡ".'],
        ['dúp đỡ', 'giúp đỡ', 'Nhầm d/gi/r: viết đúng là "giúp đỡ".'],
        ['rúp bạn', 'giúp bạn', 'Nhầm d/gi/r: viết đúng là "giúp bạn".'],
        ['dúp bạn', 'giúp bạn', 'Nhầm d/gi/r: viết đúng là "giúp bạn".'],
        ['dửa bát', 'rửa bát', 'Nhầm d/gi/r: viết đúng là "rửa bát".'],
        ['giửa bát', 'rửa bát', 'Nhầm d/gi/r: viết đúng là "rửa bát".'],
        ['dửa chén', 'rửa chén', 'Nhầm d/gi/r: viết đúng là "rửa chén".'],
        ['dửa rau', 'rửa rau', 'Nhầm d/gi/r: viết đúng là "rửa rau".'],
        ['dửa tay', 'rửa tay', 'Nhầm d/gi/r: viết đúng là "rửa tay".'],
        ['dửa mặt', 'rửa mặt', 'Nhầm d/gi/r: viết đúng là "rửa mặt".'],
        ['giọn nhà', 'dọn nhà', 'Nhầm d/gi/r: viết đúng là "dọn nhà".'],
        ['rọn nhà', 'dọn nhà', 'Nhầm d/gi/r: viết đúng là "dọn nhà".'],
        ['giọn dẹp', 'dọn dẹp', 'Nhầm d/gi/r: viết đúng là "dọn dẹp".'],
        ['rọn dẹp', 'dọn dẹp', 'Nhầm d/gi/r: viết đúng là "dọn dẹp".'],
        ['da đình', 'gia đình', 'Nhầm d/gi/r: viết đúng là "gia đình".'],
        ['ra đình', 'gia đình', 'Nhầm d/gi/r: viết đúng là "gia đình".'],
        ['cô dáo', 'cô giáo', 'Nhầm d/gi/r: viết đúng là "cô giáo".'],
        ['thầy dáo', 'thầy giáo', 'Nhầm d/gi/r: viết đúng là "thầy giáo".'],
        ['dặt quần áo', 'giặt quần áo', 'Nhầm d/gi/r: viết đúng là "giặt quần áo".'],
        ['rặt quần áo', 'giặt quần áo', 'Nhầm d/gi/r: viết đúng là "giặt quần áo".'],
        ['rễ thương', 'dễ thương', 'Nhầm d/gi/r: viết đúng là "dễ thương".'],
        ['rễ dàng', 'dễ dàng', 'Nhầm d/gi/r: viết đúng là "dễ dàng".'],
        ['rịu dàng', 'dịu dàng', 'Nhầm d/gi/r: viết đúng là "dịu dàng".'],
        ['dữ gìn', 'giữ gìn', 'Nhầm d/gi/r: viết đúng là "giữ gìn".'],
        ['thời dan', 'thời gian', 'Nhầm d/gi/r: viết đúng là "thời gian".'],
        ['dấc mơ', 'giấc mơ', 'Nhầm d/gi/r: viết đúng là "giấc mơ".'],
        ['dực rỡ', 'rực rỡ', 'Nhầm d/gi/r: viết đúng là "rực rỡ".'],
        ['dộn rã', 'rộn rã', 'Nhầm d/gi/r: viết đúng là "rộn rã".'],
        ['giộn ràng', 'rộn ràng', 'Nhầm d/gi/r: viết đúng là "rộn ràng".'],
        ['ròng sông', 'dòng sông', 'Nhầm d/gi/r: viết đúng là "dòng sông".'],

        // --- Nhầm thanh hỏi / ngã ---
        ['nghĩ ngơi', 'nghỉ ngơi', 'Nhầm hỏi/ngã: "nghỉ" (dấu hỏi) là dừng làm việc để thư giãn, còn "nghĩ" là suy nghĩ.'],
        ['nghĩ hè', 'nghỉ hè', 'Nhầm hỏi/ngã: viết đúng là "nghỉ hè".'],
        ['nghĩ học', 'nghỉ học', 'Nhầm hỏi/ngã: viết đúng là "nghỉ học".'],
        ['ngày nghĩ', 'ngày nghỉ', 'Nhầm hỏi/ngã: viết đúng là "ngày nghỉ".'],
        ['suy nghỉ', 'suy nghĩ', 'Nhầm hỏi/ngã: viết đúng là "suy nghĩ".'],
        ['giúp đở', 'giúp đỡ', 'Nhầm hỏi/ngã: viết đúng là "giúp đỡ".'],
        ['vui vẽ', 'vui vẻ', 'Nhầm hỏi/ngã: viết đúng là "vui vẻ".'],
        ['mạnh mẻ', 'mạnh mẽ', 'Nhầm hỏi/ngã: viết đúng là "mạnh mẽ".'],
        ['dủng cảm', 'dũng cảm', 'Nhầm hỏi/ngã: viết đúng là "dũng cảm".'],
        ['kĩ niệm', 'kỉ niệm', 'Nhầm hỏi/ngã: viết đúng là "kỉ niệm".'],
        ['lể phép', 'lễ phép', 'Nhầm hỏi/ngã: viết đúng là "lễ phép".'],
        ['dể chịu', 'dễ chịu', 'Nhầm hỏi/ngã: viết đúng là "dễ chịu".'],
        ['dể thương', 'dễ thương', 'Nhầm hỏi/ngã: viết đúng là "dễ thương".'],
        ['sữa chữa', 'sửa chữa', 'Nhầm hỏi/ngã: "sửa" (dấu hỏi) là làm lại cho đúng, còn "sữa" là sữa uống.'],
        ['sữa lỗi', 'sửa lỗi', 'Nhầm hỏi/ngã: viết đúng là "sửa lỗi".'],
        ['bửa cơm', 'bữa cơm', 'Nhầm hỏi/ngã: viết đúng là "bữa cơm".'],
        ['bửa ăn', 'bữa ăn', 'Nhầm hỏi/ngã: viết đúng là "bữa ăn".'],
        ['bải biển', 'bãi biển', 'Nhầm hỏi/ngã: viết đúng là "bãi biển".'],
        ['chử viết', 'chữ viết', 'Nhầm hỏi/ngã: viết đúng là "chữ viết".'],
        ['nhửng', 'những', 'Nhầm hỏi/ngã: viết đúng là "những".'],
        ['đẹp đẻ', 'đẹp đẽ', 'Nhầm hỏi/ngã: viết đúng là "đẹp đẽ".'],

        // --- Nhầm âm cuối t/c, n/ng ---
        ['nhặc rau', 'nhặt rau', 'Nhầm âm cuối t/c: viết đúng là "nhặt rau".'],
        ['quéc nhà', 'quét nhà', 'Nhầm âm cuối t/c: viết đúng là "quét nhà".'],
        ['giặc quần áo', 'giặt quần áo', 'Nhầm âm cuối t/c: "giặt" (t) mới là làm sạch quần áo.'],
        ['bác cơm', 'bát cơm', 'Nhầm âm cuối t/c: viết đúng là "bát cơm".'],
        ['rửa bác', 'rửa bát', 'Nhầm âm cuối t/c: viết đúng là "rửa bát".'],
        ['mặc trời', 'mặt trời', 'Nhầm âm cuối t/c: viết đúng là "mặt trời".'],
        ['mặc đất', 'mặt đất', 'Nhầm âm cuối t/c: viết đúng là "mặt đất".'],
        ['chủ nhậc', 'chủ nhật', 'Nhầm âm cuối t/c: viết đúng là "chủ nhật".'],
        ['tốc bụng', 'tốt bụng', 'Nhầm âm cuối t/c: viết đúng là "tốt bụng".']
    ];

    function escapeRegex(s) {
        return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // Kiểm tra toàn bộ đoạn văn -> trả về danh sách lỗi & vị trí để gạch chân đỏ
    function checkText(rawText) {
        const text = String(rawText || '').normalize('NFC');
        const low = text.toLowerCase();
        const errors = [];
        const coveredRanges = [];

        const isCovered = (start, end) => coveredRanges.some(r => !(end <= r[0] || start >= r[1]));

        // Chạy Tầng 2 trước (cụm từ sai ngữ cảnh)
        for (const [wrongPhrase, suggest, reason] of CONTEXT_SPELLING_RULES) {
            const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + escapeRegex(wrongPhrase) + ')(?=$|[^\\p{L}\\p{N}])', 'gu');
            let m;
            while ((m = re.exec(low)) !== null) {
                const start = m.index + m[1].length;
                const end = start + m[2].length;
                if (!isCovered(start, end)) {
                    coveredRanges.push([start, end]);
                    errors.push({
                        wrong: text.slice(start, end),
                        suggest: suggest,
                        reason: reason,
                        start: start,
                        end: end,
                        layer: 2
                    });
                }
            }
        }

        // Chạy Tầng 1 (từng âm tiết sai cấu trúc ngữ âm / Telex)
        const tokRe = /[\p{L}\p{N}-]+/gu;
        let tm;
        while ((tm = tokRe.exec(text)) !== null) {
            const start = tm.index;
            const end = start + tm[0].length;
            if (isCovered(start, end)) continue;
            const res = validateSyllable(tm[0]);
            if (!res.ok) {
                coveredRanges.push([start, end]);
                errors.push({
                    wrong: tm[0],
                    suggest: '',
                    reason: res.reason,
                    start: start,
                    end: end,
                    layer: 1
                });
            }
        }

        errors.sort((a, b) => a.start - b.start);
        return errors;
    }

    // Tạo HTML đoạn văn có gạch chân đỏ gợn sóng ngay trên các từ sai chính tả
    function highlightErrorsHTML(rawText, errors, escFn) {
        const text = String(rawText || '').normalize('NFC');
        const esc = escFn || (s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
        if (!errors || !errors.length) return esc(text);

        // Nếu lỗi từ AI không có sẵn start/end -> tự dò vị trí trong văn bản
        const located = [];
        const low = text.toLowerCase();
        errors.forEach(err => {
            if (typeof err.start === 'number' && typeof err.end === 'number') {
                located.push(err);
                return;
            }
            if (!err.wrong) return;
            const re = new RegExp('(^|[^\\p{L}\\p{N}])(' + escapeRegex(err.wrong.toLowerCase()) + ')(?=$|[^\\p{L}\\p{N}])', 'gu');
            const m = re.exec(low);
            if (m) {
                const start = m.index + m[1].length;
                located.push({ ...err, start, end: start + m[2].length });
            }
        });

        located.sort((a, b) => a.start - b.start);
        let out = '', cursor = 0;
        for (const err of located) {
            if (err.start < cursor) continue;
            out += esc(text.slice(cursor, err.start));
            const tip = (err.suggest ? ('Sửa thành: "' + err.suggest + '" — ') : '') + (err.reason || 'Lỗi chính tả');
            out += '<span class="spell-err" title="' + esc(tip) + '">' + esc(text.slice(err.start, err.end)) + '</span>';
            cursor = err.end;
        }
        out += esc(text.slice(cursor));
        return out;
    }

    // 3. Từ điển Từ loại cấp Tiểu học (Tầng 3 Offline cho trạm gạch dưới)
    const FUNCTION_WORDS = new Set([
        'em','tôi','mình','tớ','chúng','ta','nó','họ','ấy','này','đó','kia','ai','gì','nào','đâu',
        'và','với','cùng','nhưng','mà','thì','là','của','ở','trong','ngoài','trên','dưới','trước','sau',
        'cho','để','vì','bởi','nên','rồi','khi','lúc','từ','đến','tới','bằng','như','nếu','tuy',
        'đã','đang','sẽ','vừa','mới','sắp','hãy','đừng','chớ','rất','quá','lắm','hơi','khá','nhất',
        'cũng','vẫn','đều','lại','còn','không','chưa','chẳng','những','các','mọi','mỗi','cả','tất',
        'một','hai','ba','bốn','năm','sáu','bảy','tám','chín','mười','xong','luôn','ngay','nữa','ạ'
    ]);

    const CLEAR_NOUNS = new Set([
        'sách','vở','bút','thước','cặp','bảng','phấn','trường','lớp','nhà','phòng','khách','bếp','sân','vườn',
        'chợ','đường','phố','làng','quê','biển','sông','núi','rừng','đồng','ruộng','ao','hồ','trời','trăng',
        'sao','mây','gió','nắng','mưa','bão','tuyết','sương','nước','lửa','đất','cát','đá','cây','hoa','lá',
        'cành','quả','trái','rễ','cỏ','rau','cơm','canh','thịt','cá','trứng','bánh','kẹo','đồ','bàn','ghế',
        'giường','tủ','cửa','tường','mái','chổi','rác','thùng','khăn','bát','chén','đĩa','đũa','thìa','nồi',
        'chảo','bình','cốc','ly','tách','ấm','quần','áo','mũ','nón','giày','dép','túi','giỏ','làn','xe',
        'tàu','thuyền','đò','ông','bà','bố','ba','cha','mẹ','má','anh','chị','bạn','thầy','cô','bác','chú',
        'con','cái','chiếc','quyển','cuốn','bông','hạt','giọt','chó','cún','mèo','gà','vịt','chim','ong',
        'bướm','kiến','sâu','vẹt','rùa','voi','hươu','trâu','bò','lợn','thỏ','chuột','hôm','qua','nay',
        'mai','sáng','trưa','chiều','tối','đêm','ngày','tuần','tháng','chủ','nhật','thứ','mùa','xuân','hạ',
        'thu','đông','việc','bài','chuyện','truyện','tranh','nhạc','phim','quà','tiền','hàng','món','bữa'
    ]);

    const CLEAR_VERBS = new Set([
        'đi','chạy','nhảy','múa','hát','đọc','viết','học','làm','giúp','mua','bán','xách','quét','lau','dọn',
        'rửa','nhặt','lặt','nấu','luộc','rán','chiên','xào','ăn','uống','ngủ','nghỉ','thức','dậy','về','ra',
        'vào','lên','xuống','ngồi','đứng','nằm','chơi','cười','khóc','nói','kể','hỏi','đáp','gọi','nghe',
        'nhìn','xem','ngắm','thấy','trồng','tưới','chăm','bón','hái','cắt','gấp','phơi','giặt','xếp','cất',
        'mang','cầm','nắm','kéo','đẩy','mở','đóng','bật','tắt','vẽ','tô','nặn','dán','ghép','nối','tìm',
        'kiếm','bắt','giữ','thả','bay','bơi','lội','bò','trèo','leo','trôi','chảy','thổi','rơi','tỏa','nở',
        'mọc','yêu','thương','quý','mến','thích','nhớ','mong','ước','mơ','nghĩ','hiểu','biết','tin','sợ',
        'khen','mắng','dặn','khuyên','chào','chia','sẻ','tặng','biếu','đưa','đón','chở','dắt','gửi','nhận',
        'chuẩn','bị','tham','gia','tập','luyện','ôn','sửa','chữa','bảo','vệ','tạo','xây','dựng','trải'
    ]);

    const CLEAR_ADJS = new Set([
        'đẹp','xinh','xấu','tốt','ngoan','hiền','dữ','ác','giỏi','thông','minh','chăm','chỉ','siêng','năng',
        'cần','cù','lười','biếng','dũng','cảm','nhút','nhát','lễ','phép','vui','buồn','hạnh','phúc','sướng',
        'tự','hào','lo','lắng','to','lớn','nhỏ','bé','cao','thấp','dài','ngắn','rộng','hẹp','dày','mỏng',
        'nặng','nhẹ','nhanh','chậm','khỏe','khoẻ','yếu','mạnh','mềm','cứng','nóng','lạnh','ấm','mát','khô',
        'ướt','sạch','sẽ','bẩn','mới','cũ','sáng','tối','trong','đục','ngọt','chua','cay','đắng','mặn','thơm',
        'đỏ','xanh','vàng','trắng','đen','tím','hồng','nâu','xám','rực','rỡ','lung','linh','mênh','mông',
        'bao','la','dịu','dàng','nhẹ','nhàng','tươi','tắn','gọn','gàng','cẩn','thận','khéo','léo','ngon','hay'
    ]);

    // Kiểm tra các từ học sinh bấm gạch dưới có khớp từ loại yêu cầu không
    function checkPickedPos(pickedWords, posType, spellErrors) {
        const wrongSpellWords = new Set();
        (spellErrors || []).forEach(e => {
            String(e.wrong || '').toLowerCase().split(/\s+/).forEach(tok => {
                if (tok) wrongSpellWords.add(tok);
            });
        });

        const badDetails = [];
        (pickedWords || []).forEach(w => {
            const lw = String(w || '').normalize('NFC').toLowerCase().replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
            if (!lw) return;

            if (FUNCTION_WORDS.has(lw)) {
                badDetails.push({ word: w, why: 'là từ nối / đại từ / phó từ' });
                return;
            }
            if (posType === 'verb') {
                if (CLEAR_NOUNS.has(lw) && !CLEAR_VERBS.has(lw)) {
                    const extra = wrongSpellWords.has(lw) ? ' (đang viết sai chính tả)' : '';
                    badDetails.push({ word: w, why: 'là danh từ' + extra });
                } else if (CLEAR_ADJS.has(lw) && !CLEAR_VERBS.has(lw)) {
                    badDetails.push({ word: w, why: 'là tính từ' });
                }
            } else if (posType === 'noun') {
                if (CLEAR_VERBS.has(lw) && !CLEAR_NOUNS.has(lw)) {
                    badDetails.push({ word: w, why: 'là động từ' });
                } else if (CLEAR_ADJS.has(lw) && !CLEAR_NOUNS.has(lw)) {
                    badDetails.push({ word: w, why: 'là tính từ' });
                }
            } else if (posType === 'adj') {
                if (CLEAR_NOUNS.has(lw) && !CLEAR_ADJS.has(lw)) {
                    badDetails.push({ word: w, why: 'là danh từ' });
                } else if (CLEAR_VERBS.has(lw) && !CLEAR_ADJS.has(lw)) {
                    badDetails.push({ word: w, why: 'là động từ' });
                }
            }
        });

        return badDetails;
    }

    global.ViChecker = {
        validateSyllable,
        checkText,
        highlightErrorsHTML,
        checkPickedPos
    };
})(window);