/**
 * js/iscore-directory.js - i-Score Codes Directory (DPID Codes Lookup)
 * Search / filter / render / export UI for the i-Score directory.
 *
 * The data lives in js/iscore-data.js (window.IScoreRecords) - the single
 * source of truth; this file only reads it (see `records` below).
 * Integrated natively into Loan Calculator PWA.
 */

(function () {
    'use strict';

    const records = window.IScoreRecords;

    const GROUPS = [
        ["البنوك", ["بنوك مصرية (مؤسسة في مصر)", "فروع بنوك أجنبية"]],
        ["التمويل غير المصرفي", ["تمويل استهلاكي وشركات", "تأجير تمويلي", "تمويل عقاري", "تخصيم واستثمار", "بطاقات وائتمان", "عقارات وتطوير"]],
        ["التمويل متناهي الصغر والمشروعات", ["شركات تمويل متناهي الصغر", "تمويل المشروعات المتوسطة والصغيرة", "جمعيات ومؤسسات أهلية (متناهي الصغر)"]],
        ["جهات وهيئات أخرى", ["جهات تمويل وتنمية", "جهات رقابية", "خدمات مالية واستثمار", "مرافق وخدمات", "مؤسسات وجمعيات"]]
    ];

    const SHORT = {
        "بنوك مصرية (مؤسسة في مصر)": "بنك مصري",
        "فروع بنوك أجنبية": "فرع بنك أجنبي",
        "تمويل استهلاكي وشركات": "تمويل استهلاكي",
        "تأجير تمويلي": "تأجير تمويلي",
        "تمويل عقاري": "تمويل عقاري",
        "تخصيم واستثمار": "تخصيم واستثمار",
        "بطاقات وائتمان": "بطاقات وائتمان",
        "عقارات وتطوير": "عقارات وتطوير",
        "شركات تمويل متناهي الصغر": "تمويل متناهي الصغر",
        "تمويل المشروعات المتوسطة والصغيرة": "تمويل مشروعات (SMEs)",
        "جمعيات ومؤسسات أهلية (متناهي الصغر)": "جمعية / مؤسسة أهلية",
        "جهات تمويل وتنمية": "تمويل وتنمية",
        "جهات رقابية": "جهة رقابية",
        "خدمات مالية واستثمار": "خدمات مالية",
        "مرافق وخدمات": "مرافق وخدمات",
        "مؤسسات وجمعيات": "مؤسسة أهلية"
    };

    // English labels for groups and categories, so the directory follows the
    // app language instead of staying Arabic-only. The data itself stays
    // Arabic-keyed; only the displayed labels translate.
    const GROUP_EN = {
        'البنوك': 'Banks',
        'التمويل غير المصرفي': 'Non-Bank Finance',
        'التمويل متناهي الصغر والمشروعات': 'Microfinance & SMEs',
        'جهات وهيئات أخرى': 'Other Entities & Authorities'
    };

    const CAT_EN = {
        'بنوك مصرية (مؤسسة في مصر)': 'Egyptian Bank',
        'فروع بنوك أجنبية': 'Foreign Bank Branch',
        'تمويل استهلاكي وشركات': 'Consumer Finance',
        'تأجير تمويلي': 'Leasing',
        'تمويل عقاري': 'Mortgage Finance',
        'تخصيم واستثمار': 'Factoring & Investment',
        'بطاقات وائتمان': 'Cards & Credit',
        'عقارات وتطوير': 'Real Estate & Development',
        'شركات تمويل متناهي الصغر': 'Microfinance Company',
        'تمويل المشروعات المتوسطة والصغيرة': 'SME Finance',
        'جمعيات ومؤسسات أهلية (متناهي الصغر)': 'NGO / Association',
        'جهات تمويل وتنمية': 'Development Finance',
        'جهات رقابية': 'Regulator',
        'خدمات مالية واستثمار': 'Financial Services',
        'مرافق وخدمات': 'Utilities & Services',
        'مؤسسات وجمعيات': 'Institution / Association'
    };

    const SHORT_EN = {
        'بنوك مصرية (مؤسسة في مصر)': 'Egyptian Bank',
        'فروع بنوك أجنبية': 'Foreign Branch',
        'تمويل استهلاكي وشركات': 'Consumer Finance',
        'تأجير تمويلي': 'Leasing',
        'تمويل عقاري': 'Mortgage',
        'تخصيم واستثمار': 'Factoring',
        'بطاقات وائتمان': 'Cards & Credit',
        'عقارات وتطوير': 'Real Estate',
        'شركات تمويل متناهي الصغر': 'Microfinance',
        'تمويل المشروعات المتوسطة والصغيرة': 'SME Finance',
        'جمعيات ومؤسسات أهلية (متناهي الصغر)': 'NGO / Association',
        'جهات تمويل وتنمية': 'Development',
        'جهات رقابية': 'Regulator',
        'خدمات مالية واستثمار': 'Financial Services',
        'مرافق وخدمات': 'Utilities',
        'مؤسسات وجمعيات': 'Institution'
    };

    const curLang = () => ((document.documentElement.lang || 'ar').slice(0, 2) === 'en' ? 'en' : 'ar');
    const tr = key => (window.t(curLang(), key));
    const groupLabel = g => (curLang() === 'en' ? (GROUP_EN[g] || g) : g);
    const catLabel = c => (curLang() === 'en' ? (CAT_EN[c] || c) : c);
    const catShort = c => (curLang() === 'en' ? (SHORT_EN[c] || CAT_EN[c] || c) : (SHORT[c] || c));

    const known = new Set(GROUPS.flatMap(g => g[1]));
    const extra = [...new Set(records.map(r => r.category))].filter(c => !known.has(c));
    if (extra.length) GROUPS[3][1].push(...extra);

    const normStr = s => (s || '').toLowerCase()
        .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
        .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
        .normalize('NFKD').replace(/[ً-ٰٟـ]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
        .replace(/ڤ/g, 'ف').replace(/پ/g, 'ب').replace(/چ/g, 'ج').replace(/گ/g, 'ك');

    const cleanTokens = s => normStr(s).replace(/[^\p{L}\p{N}\s]+/gu, ' ').split(/\s+/).filter(Boolean);
    const STOP_EN_SINGLE = new Set(['egypt', 'egyptian', 'company', 'co', 'corporation', 'corp', 'limited', 'ltd', 'sae', 'and', 'for', 'the', 'development', 'enterprise', 'services', 'microfinance', 'leasing', 'factoring', 'finance', 'bank', 'group']);

    const esc = s => String(s).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));

    // Strip the Arabic definite article from a word (original's stripAl):
    // "البنك" and "بنك" must match each other in search.
    const stripAl = w => (w.length > 3 && w.startsWith('ال') ? w.slice(2) : w);

    // Pre-process and index records for sub-millisecond search.
    // Field set mirrors the original directory: the normalized Arabic /
    // English / alias / category strings the phrase matcher needs, and the
    // ال-stripped word lists. _allNorm also covers category and note, so
    // searching a category name or a word from a note finds the record.
    records.forEach(r => {
        r.hist = r.status === 'historical';
        r.cancelled = r.status === 'cancelled';
        r.inactive = r.hist || r.cancelled;
        r.unv = !!r.unv;
        r._code = (r.code || '').toLowerCase();
        r._arNorm = normStr(r.ar || '');
        r._arWords = cleanTokens(r.ar || '');
        r._arWordsAl = r._arWords.map(stripAl);
        r._arAl = r._arWordsAl.join(' ');
        r._enNorm = normStr(r.en || '');
        r._aliasNorm = normStr(r.alias || '');
        r._aliasWords = cleanTokens(r.alias || '');
        r._aliasWordsAl = r._aliasWords.map(stripAl);
        r._catNorm = normStr(r.category || '');
        r._allNorm = normStr([r.code, r.ar, r.en, r.alias || '', r.category || '', r.note || ''].join(' '));
        const wordsAr = r._arWords, wordsEn = cleanTokens(r.en), wordsAlias = r._aliasWords;
        r._words = [...new Set([...wordsAr, ...wordsEn, ...wordsAlias, r._code])];
        r._wordsEnSig = wordsEn.filter(w => !STOP_EN_SINGLE.has(w));
    });

    const state = {
        cat: 'الكل',
        // Like the original, inactive (cancelled / historical) codes are
        // hidden while browsing by default; searching reveals them.
        hideHist: true,
        notesOnly: false,
        sort: 'code'
    };

    let filtered = [];
    let renderRaf = 0, renderGen = 0;
    const total = records.length;
    const inactiveN = records.filter(r => r.inactive).length;
    const notesN = records.filter(r => r.note).length;

    // The original's matcher, ported as-is (bilingual labels aside).
    // Returns { matchFn, scoreFn, isSearch } for the query.
    // - No query: browsing mode — inactive hidden unless the toggle is off.
    // - Query: inactive records DO match (the original shows them when
    //   searched by code or name), but score lower than active ones.
    // preFilter: records that pass the current notesOnly/category
    // pre-filter (used only to scope hasPhraseMatch — matchFn itself
    // stays category-agnostic so the per-category counts stay correct).
    // v2.9.21 (#44)
    function evalMatch(raw, preFilter) {
        const rawTrim = (raw || '').trim();
        if (!rawTrim) {
            return {
                matchFn: r => (!state.hideHist || !r.inactive) && (!state.notesOnly || !!r.note),
                scoreFn: () => 0,
                isSearch: false
            };
        }

        const qNorm = normStr(rawTrim);
        const tokens = cleanTokens(rawTrim);
        const tokensAl = tokens.map(stripAl);

        if (tokens.length === 1 && rawTrim.length === 1) {
            const q = qNorm;
            const isAscii = /^[a-z0-9]$/i.test(q);
            return {
                matchFn: r => {
                    if (state.notesOnly && !r.note) return false;
                    if (isAscii) {
                        return r._code.includes(q) || r._wordsEnSig.some(w => w.startsWith(q)) || r._aliasWords.some(w => w.startsWith(q));
                    }
                    // v2.9.21 (#45): a single Arabic letter matches a word
                    // START only. The old `includes` arm matched a huge
                    // share of the directory (e.g. 'ب'), and every hit
                    // scored the same, so ordering fell back to code sort.
                    return r._words.some(w => w.startsWith(q));
                },
                scoreFn: r => (r._code.startsWith(q) ? 1000 : 500) + (!r.inactive ? 200 : 0),
                isSearch: true
            };
        }

        const escapedTokens = tokens.map(t => {
            const bare = stripAl(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            return '(?:ال)?' + bare;
        });
        const phraseRe = new RegExp('(?:^|\\s)' + escapedTokens.join('\\s+') + '(?=\\s|$)', 'i');
        const barePhraseRe = new RegExp(tokens.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'), 'i');

        // v2.9.21 (#44): scope the phrase gate to the records that pass
        // the active filters. The old global scan meant that, with
        // "With notes only" on, if the only phrase match had no note,
        // the result was empty even though token-AND records WITH notes
        // existed that the fallback branch would have returned (same
        // for a phrase match in another category).
        const pre = preFilter || (() => true);
        const hasPhraseMatch = records.some(r => pre(r) && (
            phraseRe.test(r._arNorm) || (r._aliasNorm && phraseRe.test(r._aliasNorm)) ||
            barePhraseRe.test(r._enNorm) || barePhraseRe.test(r._catNorm) || r._code.includes(qNorm)
        ));

        const matchFn = r => {
            if (state.notesOnly && !r.note) return false;
            if (hasPhraseMatch) {
                return r._code.includes(qNorm) ||
                    phraseRe.test(r._arNorm) ||
                    (r._aliasNorm && phraseRe.test(r._aliasNorm)) ||
                    barePhraseRe.test(r._enNorm) ||
                    barePhraseRe.test(r._catNorm);
            }
            return tokens.every((tok, i) => r._allNorm.includes(tok) || r._allNorm.includes(tokensAl[i]) || r._words.some(w => w.startsWith(tok)));
        };

        const tokAl = tokensAl.join(' ');
        const scoreFn = r => {
            let sc = 0;
            if (r._code === qNorm) sc += 25000;
            else if (r._code.startsWith(qNorm)) sc += 18000;
            else if (r._code.includes(qNorm)) sc += 12000;

            if (r._arNorm === qNorm || r._arAl === tokAl) sc += 15000;
            else if (r._arNorm.startsWith(qNorm) || r._arAl.startsWith(tokAl)) sc += 11000;
            else if (phraseRe.test(r._arNorm)) sc += 8000;
            else if (r._aliasNorm && phraseRe.test(r._aliasNorm)) sc += 6000;
            else if (barePhraseRe.test(r._enNorm)) sc += 5000;
            else if (barePhraseRe.test(r._catNorm)) sc += 3000;
            else sc += 1000;

            if (!r.inactive) sc += 500;
            return sc;
        };

        return { matchFn, scoreFn, isSearch: true };
    }

    function hl(t, raw) {
        if (!t || !raw) return esc(t);
        const qTrim = raw.trim();
        if (!qTrim) return esc(t);
        const escapedRaw = esc(t);
        if (/^[a-zA-Z0-9\s]+$/.test(qTrim)) {
            const escaped = qTrim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            // v2.10.1: highlight the WHOLE WORD containing the match, not
            // the matched substring -- a <mark> inside a word splits it
            // visually ("BANQUE" showed as "BANQU E"). Word chars on both
            // sides extend the match to the word boundaries.
            const re = new RegExp('([A-Za-z0-9]*' + escaped + '[A-Za-z0-9]*)', 'gi');
            return escapedRaw.replace(re, '<mark class="iscore-mark">$1</mark>');
        }
        // v2.9.21 (#46): search strips a leading ال for matching, so
        // the highlight must match with or without it ("البنك" highlights
        // "بنك" too). The ال itself matches its alef variants.
        let q = qTrim;
        let alPrefix = '';
        if (q.startsWith('ال') && q.length > 2) {
            alPrefix = '(?:[اأإآٱ]ل)?';
            q = q.slice(2);
        }
        let pattern = alPrefix;
        for (const ch of q) {
            if (/[اأإآٱ]/.test(ch)) pattern += '[اأإآٱ]';
            else if (/[يىئ]/.test(ch)) pattern += '[يىئ]';
            else if (/[هة]/.test(ch)) pattern += '[هة]';
            else if (/[وؤ]/.test(ch)) pattern += '[وؤ]';
            else if (/\s/.test(ch)) pattern += '\\s+';
            else pattern += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        }
        // v2.10.1: as above, the whole word (Arabic word chars on both
        // sides) -- an intra-word <mark> breaks Arabic letter joining,
        // so "بنك" showed as "بن ك". The ال-prefix and variant
        // classes inside `pattern` are unchanged.
        const AR_WORD = '[\\u0621-\\u064A\\u066E-\\u06D3\\u0640\\u064B-\\u0652]';
        try {
            const re = new RegExp('(' + AR_WORD + '*' + pattern + AR_WORD + '*)', 'gi');
            return escapedRaw.replace(re, '<mark class="iscore-mark">$1</mark>');
        } catch (_) {
            return escapedRaw;
        }
    }

    const MENU_CLASSES = {
        VISIBLE: ['visible', 'opacity-100', 'scale-100', 'translate-y-0', 'pointer-events-auto'],
        HIDDEN: ['invisible', 'opacity-0', 'scale-95', '-translate-y-2', 'pointer-events-none']
    };

    function openIscoreMenu(menu, trigger) {
        if (!menu) return;
        menu.classList.remove(...MENU_CLASSES.HIDDEN);
        menu.classList.add(...MENU_CLASSES.VISIBLE);
        if (trigger) trigger.setAttribute('aria-expanded', 'true');
    }

    function closeIscoreMenu(menu, trigger) {
        if (!menu) return;
        menu.classList.remove(...MENU_CLASSES.VISIBLE);
        menu.classList.add(...MENU_CLASSES.HIDDEN);
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }

    function isIscoreMenuOpen(menu) {
        return menu && !menu.classList.contains('invisible');
    }

    // v2.9.23 (Stage 8): the category menu is rebuilt only when its
    // content actually changes (counts, selection, or language). It
    // used to be rebuilt on every keystroke, destroying focus if the
    // menu was open.
    let _lastCatMenuSig = null;
    function updateCategoryDropdown(c, all) {
        const catMenu = document.getElementById('iscore-cat-menu');
        const catVal = document.getElementById('iscore-cat-val');
        if (!catMenu || !catVal) return;
        const sig = JSON.stringify([c, all, state.cat, curLang()]);
        if (sig === _lastCatMenuSig) return;
        _lastCatMenuSig = sig;

        const isAllSel = state.cat === 'الكل';
        let d = `<button type="button" class="dropdown-option ${isAllSel ? 'selected font-semibold' : ''}" data-cat="الكل" role="option" aria-selected="${isAllSel}">
            <span class="truncate">${esc(tr('iscoreAllEntities'))}</span>
            <span class="iscore-menu-count">${all}</span>
            <svg class="check-icon w-4 h-4 ms-auto text-teal-600 dark:text-teal-400 ${isAllSel ? '' : 'hidden'}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><use href="#icon-check"/></svg>
        </button>`;

        let firstGroup = true;
        GROUPS.forEach(([g, cats]) => {
            const present = cats.filter(x => records.some(r => r.category === x));
            if (!present.length) return;
            d += `<div class="iscore-menu-group ${firstGroup ? 'iscore-menu-group-first' : ''} select-none">${esc(groupLabel(g))}</div>`;
            firstGroup = false;
            present.forEach(x => {
                const n = c[x] || 0;
                const isSel = state.cat === x;
                d += `<button type="button" class="dropdown-option ${isSel ? 'selected font-semibold' : ''} ${n ? '' : 'opacity-40 pointer-events-none'}" data-cat="${esc(x)}" role="option" aria-selected="${isSel}" ${n ? '' : 'disabled'}>
                    <span class="truncate">${esc(catLabel(x))}</span>
                    <span class="iscore-menu-count">${n}</span>
                    <svg class="check-icon w-4 h-4 ms-auto text-teal-600 dark:text-teal-400 ${isSel ? '' : 'hidden'}" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><use href="#icon-check"/></svg>
                </button>`;
            });
        });

        catMenu.innerHTML = d;
        if (state.cat === 'الكل') {
            catVal.textContent = `${tr('iscoreAllEntities')} (${all})`;
        } else {
            catVal.textContent = `${catLabel(state.cat)} (${c[state.cat] || 0})`;
        }
    }

    function updateSortUI() {
        const names = { code: tr('iscoreSortCode'), name: tr('iscoreSortName'), cat: tr('iscoreSortCat') };
        const sortVal = document.getElementById('iscore-sort-val');
        if (sortVal) sortVal.textContent = names[state.sort] || tr('iscoreSortCode');
        document.querySelectorAll('#iscore-sort-menu .dropdown-option').forEach(b => {
            const isSel = b.dataset.sort === state.sort;
            b.classList.toggle('selected', isSel);
            b.classList.toggle('font-semibold', isSel);
            b.setAttribute('aria-selected', isSel ? 'true' : 'false');
            const check = b.querySelector('.check-icon');
            if (check) check.classList.toggle('hidden', !isSel);
        });
    }

    // Note icons from the original (SVG, not text glyphs): info for
    // historical, ✕-in-circle for cancelled, warning triangle otherwise.
    const NOTE_ICONS = {
        historical: `<svg class="iscore-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><circle cx="12" cy="8" r="1.2" fill="currentColor" stroke="none"></circle></svg>`,
        cancelled: `<svg class="iscore-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
        default: `<svg class="iscore-note-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><circle cx="12" cy="17" r="1.1" fill="currentColor" stroke="none"></circle></svg>`
    };

    // One row, mirroring the original's rowHTML: badges are an else-if
    // chain (cancelled, then historical, then unverified — never two), the
    // note icon follows the record status, and cancelled / historical rows
    // get their own row class for the dimmed names + note colours.
    function rowHTML(r, raw) {
        const lang = curLang();
        let badge = '';
        let rowClass = '';
        // v2.9.23 (Stage 8): badges render independently, not as an
        // else-if chain — a record can be both cancelled and
        // unverified, and the old chain silently dropped the second
        // badge. (In the current data no record is both, so this is
        // latent, not live — but a future data edit would have hit it.)
        if (r.cancelled) {
            badge += `<span class="iscore-badge iscore-badge-cancelled select-none">${esc(tr('iscoreCancelledBadge'))}</span>`;
            rowClass = 'iscore-row-cancelled';
        }
        if (r.hist) {
            badge += `<span class="iscore-badge iscore-badge-hist select-none">${esc(tr('iscoreHistoricalBadge'))}</span>`;
            if (!rowClass) rowClass = 'iscore-row-hist';
        }
        if (r.unv) {
            badge += `<span class="iscore-badge iscore-badge-unv select-none" title="${esc(tr('iscoreUnverifiedTitle'))}">${esc(tr('iscoreUnverifiedBadge'))}</span>`;
        }
        return `
            <tr class="iscore-row ${rowClass}">
                <td class="iscore-tc-code">
                    <button type="button" class="iscore-code-copy" data-copy-code="${esc(r.code)}" title="${esc(tr('iscoreCodeCopied'))}" aria-label="${esc(tr('iscoreCodeCopied'))}">
                        <span class="iscore-code select-text">${hl(r.code, raw)}</span>
                        <svg class="iscore-copy-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                    </button>
                </td>
                <td class="iscore-tc-ent">
                    <div class="iscore-name-main select-text" lang="${lang === 'en' ? 'en' : 'ar'}">
                        ${hl(lang === 'en' ? (r.en || r.ar) : (r.ar || r.en), raw)}
                        ${badge}
                    </div>
                    <div class="iscore-name-sub select-text" lang="${lang === 'en' ? 'ar' : 'en'}" dir="${lang === 'en' ? 'rtl' : 'ltr'}">${hl(lang === 'en' ? r.ar : r.en, raw)}</div>
                    ${r.alias ? `<div class="iscore-meta select-text">${esc(tr('iscoreAlsoKnownAs'))}${hl(r.alias, raw)}</div>` : ''}
                    ${r.note ? `<div class="iscore-note select-text"><span class="select-none" aria-hidden="true">${NOTE_ICONS[r.status] || NOTE_ICONS.default}</span><span>${hl(r.note, raw)}</span></div>` : ''}
                </td>
                <td class="iscore-tc-cat">
                    <span class="iscore-tag select-none" title="${esc(catLabel(r.category))}">${hl(catShort(r.category), raw)}</span>
                </td>
            </tr>
        `;
    }

    function render() {
        // Coalesce rapid input: a newer render cancels the older one's
        // pending chunk pump (generation guard, as in the original).
        cancelAnimationFrame(renderRaf);
        const gen = ++renderGen;

        const searchInput = document.getElementById('iscore-search');
        if (!searchInput) return;

        const raw = searchInput.value.trim();
        // v2.9.21 (#44): the pre-filter for the phrase gate — the records
        // that would actually appear (notesOnly + the selected category).
        const ev = evalMatch(raw, r => (!state.notesOnly || !!r.note) && (state.cat === 'الكل' || r.category === state.cat));

        // One pass: per-category counts (search-aware, before the category
        // filter) and the filtered list, exactly like the original.
        const c = {};
        let all = 0;
        filtered = [];
        for (let i = 0; i < records.length; i++) {
            const r = records[i];
            if (ev.matchFn(r)) {
                c[r.category] = (c[r.category] || 0) + 1;
                all++;
                if (state.cat === 'الكل' || r.category === state.cat) filtered.push(r);
            }
        }

        updateCategoryDropdown(c, all);
        updateSortUI();

        const s = state.sort;
        const lang = curLang();
        const cmpBySort = (a, b) => {
            if (s === 'name') return (lang === 'en' ? (a.en || a.ar) : (a.ar || a.en)).localeCompare(lang === 'en' ? (b.en || b.ar) : (b.ar || b.en), lang);
            if (s === 'cat') return catLabel(a.category).localeCompare(catLabel(b.category), lang) || a.code.localeCompare(b.code);
            return a.code.localeCompare(b.code);
        };
        // While searching, the original ranks by relevance score first
        // (exact code > code prefix > Arabic name > alias > English name >
        // category), with the chosen sort as the tie-break.
        if (ev.isSearch) {
            for (let i = 0; i < filtered.length; i++) filtered[i]._score = ev.scoreFn(filtered[i]);
            filtered.sort((a, b) => (b._score || 0) - (a._score || 0) || cmpBySort(a, b));
        } else {
            filtered.sort(cmpBySort);
        }

        // Keep the filter pills in sync with state (they start hidden-off
        // in the original's default: inactive hidden, notes off).
        const toggleHist = document.getElementById('iscore-toggle-hist');
        if (toggleHist) {
            // v2.9.21 (#42): search always reveals cancelled/historical
            // (the approved v2.9.7 behaviour), so while a query is
            // present the pill is shown as inactive — it is not applying,
            // and showing it pressed would lie about the results.
            const pillActive = state.hideHist && !raw;
            toggleHist.setAttribute('aria-pressed', pillActive ? 'true' : 'false');
            toggleHist.classList.toggle('is-active', pillActive);
        }
        const toggleNotes = document.getElementById('iscore-toggle-notes');
        if (toggleNotes) {
            toggleNotes.setAttribute('aria-pressed', state.notesOnly ? 'true' : 'false');
            toggleNotes.classList.toggle('is-active', state.notesOnly);
        }
        const histCount = document.getElementById('iscore-hist-count');
        if (histCount) histCount.textContent = `(${inactiveN.toLocaleString('en-US')})`;
        const notesCount = document.getElementById('iscore-notes-count');
        if (notesCount) notesCount.textContent = `(${notesN.toLocaleString('en-US')})`;

        const rowsTbody = document.getElementById('iscore-rows');
        const emptyState = document.getElementById('iscore-empty');
        const countSpan = document.getElementById('iscore-count');
        const chipsSpan = document.getElementById('iscore-chips');
        const liveSpan = document.getElementById('iscore-live');

        // Chunked rendering, as in the original: first 60 rows at once,
        // then 150-row chunks on animation frames so typing stays smooth.
        if (rowsTbody) {
            const FIRST_BATCH = 60, CHUNK = 150;
            rowsTbody.innerHTML = filtered.slice(0, FIRST_BATCH).map(r => rowHTML(r, raw)).join('');
            if (filtered.length > FIRST_BATCH) {
                let idx = FIRST_BATCH;
                const pump = () => {
                    if (gen !== renderGen) return;
                    const end = Math.min(idx + CHUNK, filtered.length);
                    let html = '';
                    for (; idx < end; idx++) html += rowHTML(filtered[idx], raw);
                    rowsTbody.insertAdjacentHTML('beforeend', html);
                    if (idx < filtered.length) renderRaf = requestAnimationFrame(pump);
                };
                renderRaf = requestAnimationFrame(pump);
            }
        }

        if (emptyState) emptyState.classList.toggle('hidden', filtered.length > 0);
        const table = document.getElementById('iscore-table');
        if (table) table.classList.toggle('hidden', filtered.length === 0);

        if (countSpan) {
            // Browsing with inactive hidden: the original says how many
            // are available and how many are hidden; otherwise "of total".
            if (state.cat !== 'الكل') {
                // v2.9.21 (#43): with a category selected, state the
                // category total as the denominator — "N of 1081" and
                // "N available (380 hidden)" both misstate it. c[] is
                // the search-aware per-category count, before the
                // category filter.
                const catTotal = c[state.cat] || 0;
                countSpan.innerHTML = `<strong>${filtered.length.toLocaleString('en-US')}</strong> <span class="text-slate-500 dark:text-slate-400 font-normal">${esc(tr('iscoreCountOfCat').replace('{total}', catTotal.toLocaleString('en-US')).replace('{category}', catLabel(state.cat)))}</span>`;
            } else if (state.hideHist && !raw) {
                countSpan.innerHTML = `<strong>${filtered.length.toLocaleString('en-US')}</strong> <span class="text-slate-500 dark:text-slate-400 font-normal">${esc(tr('iscoreCountAvailable').replace('{hidden}', inactiveN.toLocaleString('en-US')))}</span>`;
            } else {
                countSpan.innerHTML = `<strong>${filtered.length.toLocaleString('en-US')}</strong> <span class="text-slate-500 dark:text-slate-400 font-normal">${esc(tr('iscoreCountOf').replace('{total}', total.toLocaleString('en-US')))}</span>`;
            }
        }

        if (chipsSpan) {
            let f = '';
            if (state.cat !== 'الكل') {
                f += `<span class="iscore-fchip select-none">${esc(catShort(state.cat))}<button type="button" data-clear="cat" aria-label="${esc(tr('iscoreClearCatFilter'))}">×</button></span>`;
            }
            // v2.9.23 (Stage 8): the "Including cancelled & historical"
            // chip is removed — it duplicated the Hide pill (two controls
            // for one state). The pill is the only toggle now.
            if (state.notesOnly) {
                f += `<span class="iscore-fchip select-none">${esc(tr('iscoreChipNotesOnly'))}<button type="button" data-clear="notes" aria-label="${esc(tr('iscoreClearNotes'))}">×</button></span>`;
            }
            if (raw) {
                f += `<span class="iscore-fchip select-none">«${esc(raw)}»<button type="button" data-clear="q" aria-label="${esc(tr('iscoreClearSearch'))}">×</button></span>`;
            }
            chipsSpan.innerHTML = f;
        }

        if (liveSpan) liveSpan.textContent = raw ? tr('iscoreFoundCount').replace('{n}', filtered.length.toLocaleString('en-US')) : '';
    }

    function exportCsv() {
        // The original exports the whole directory (all records, not the
        // current filter), with the original's four status strings.
        const rows = [
            [tr('iscoreCsvCode'), tr('iscoreCsvArName'), tr('iscoreCsvEnName'), tr('iscoreCsvCategory'), tr('iscoreCsvStatus'), tr('iscoreCsvAlias'), tr('iscoreCsvNote')],
            ...records.map(x => [
                x.code,
                x.ar,
                x.en,
                // v2.9.21 (#47): the Category column was raw Arabic even
                // in English mode, although catLabel() already translates
                // every category. Alias/note stay Arabic-only — the data
                // has no English for them.
                catLabel(x.category),
                x.cancelled ? tr('iscoreCancelledBadge') : (x.status === 'historical' ? tr('iscoreHistoricalBadge') : (x.unv ? tr('iscoreUnverifiedBadge') : tr('iscoreStatusRegistered'))),
                x.alias || '',
                x.note || ''
            ])
        ];
        const csv = '\ufeff' + rows.map(r => r.map(v => '"' + String(v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'iscore-codes-directory.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);

        // v2.9.21 (#47): the toast goes through the dictionary (it
        // was hardcoded, and it tested document.documentElement.lang
        // === 'ar' exactly while curLang() slices 2 chars, so
        // lang="ar-EG" showed English).
        window.showToast(tr('iscoreCsvExported'), 'success');
    }

    function setupIscoreDropdownKeys(btn, menu) {
        if (!btn || !menu) return;
        btn.addEventListener('keydown', e => {
            if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
                e.preventDefault();
                openIscoreMenu(menu, btn);
                const items = Array.from(menu.querySelectorAll('button:not([disabled])'));
                const sel = menu.querySelector('.selected') || items[0];
                if (sel) sel.focus();
            }
        });
        menu.addEventListener('keydown', e => {
            const items = Array.from(menu.querySelectorAll('button:not([disabled])'));
            const idx = items.indexOf(document.activeElement);
            if (e.key === 'ArrowDown') {
                e.preventDefault();
                const next = items[idx + 1] || items[0];
                if (next) next.focus();
            } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                const prev = items[idx - 1] || items[items.length - 1];
                if (prev) prev.focus();
            } else if (e.key === 'Home') {
                e.preventDefault();
                if (items[0]) items[0].focus();
            } else if (e.key === 'End') {
                e.preventDefault();
                if (items[items.length - 1]) items[items.length - 1].focus();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                closeIscoreMenu(menu, btn);
                btn.focus();
            }
        });
    }

    function initListeners() {
        const searchInput = document.getElementById('iscore-search');
        if (searchInput) {
            searchInput.addEventListener('input', render);
            searchInput.addEventListener('keydown', e => {
                if (e.key === 'Escape') {
                    searchInput.value = '';
                    render();
                }
            });
        }

        // Modern filter pills
        const toggleHist = document.getElementById('iscore-toggle-hist');
        if (toggleHist) {
            toggleHist.addEventListener('click', () => {
                window.haptic('light');
                state.hideHist = !state.hideHist;
                toggleHist.setAttribute('aria-pressed', state.hideHist ? 'true' : 'false');
                toggleHist.classList.toggle('is-active', state.hideHist);
                render();
            });
        }

        const toggleNotes = document.getElementById('iscore-toggle-notes');
        if (toggleNotes) {
            toggleNotes.addEventListener('click', () => {
                window.haptic('light');
                state.notesOnly = !state.notesOnly;
                toggleNotes.setAttribute('aria-pressed', state.notesOnly ? 'true' : 'false');
                toggleNotes.classList.toggle('is-active', state.notesOnly);
                render();
            });
        }

        // Export button
        const exportBtn = document.getElementById('iscore-export-btn');
        if (exportBtn) {
            exportBtn.addEventListener('click', () => {
                window.haptic('light');
                exportCsv();
            });
        }

        // Dropdown toggles
        const catBtn = document.getElementById('iscore-cat-btn');
        const catMenu = document.getElementById('iscore-cat-menu');
        const sortBtn = document.getElementById('iscore-sort-btn');
        const sortMenu = document.getElementById('iscore-sort-menu');

        if (catBtn && catMenu) {
            catBtn.addEventListener('click', e => {
                e.stopPropagation();
                const isOpen = isIscoreMenuOpen(catMenu);
                closeIscoreMenu(sortMenu, sortBtn);
                if (isOpen) {
                    closeIscoreMenu(catMenu, catBtn);
                } else {
                    openIscoreMenu(catMenu, catBtn);
                }
            });
        }

        if (catMenu) {
            catMenu.addEventListener('click', e => {
                const b = e.target.closest('[data-cat]');
                if (b) {
                    state.cat = b.dataset.cat;
                    closeIscoreMenu(catMenu, catBtn);
                    render();
                }
            });
        }

        if (sortBtn && sortMenu) {
            sortBtn.addEventListener('click', e => {
                e.stopPropagation();
                const isOpen = isIscoreMenuOpen(sortMenu);
                closeIscoreMenu(catMenu, catBtn);
                if (isOpen) {
                    closeIscoreMenu(sortMenu, sortBtn);
                } else {
                    openIscoreMenu(sortMenu, sortBtn);
                }
            });
        }

        if (sortMenu) {
            sortMenu.addEventListener('click', e => {
                const b = e.target.closest('[data-sort]');
                if (b) {
                    state.sort = b.dataset.sort;
                    closeIscoreMenu(sortMenu, sortBtn);
                    render();
                }
            });
        }

        // Close dropdowns on outside click or Escape
        document.addEventListener('click', e => {
            if (!e.target.closest('#iscore-cat-wrap')) {
                closeIscoreMenu(catMenu, catBtn);
            }
            if (!e.target.closest('#iscore-sort-wrap')) {
                closeIscoreMenu(sortMenu, sortBtn);
            }
        });

        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') {
                closeIscoreMenu(catMenu, catBtn);
                closeIscoreMenu(sortMenu, sortBtn);
            }
        });

        // Clear chips (cat / inactive / notes / search, as in the original)
        const chipsSpan = document.getElementById('iscore-chips');
        if (chipsSpan) {
            chipsSpan.addEventListener('click', e => {
                const b = e.target.closest('[data-clear]');
                if (!b) return;
                const c = b.dataset.clear;
                if (c === 'cat') state.cat = 'الكل';
                else if (c === 'inactive') state.hideHist = true;
                else if (c === 'notes') state.notesOnly = false;
                else if (searchInput) searchInput.value = '';
                render();
            });
        }

        // Keyboard navigation in the dropdowns (original's
        // setupDropdownKeys): arrows move, Home/End jump, Escape closes.
        setupIscoreDropdownKeys(catBtn, catMenu);
        setupIscoreDropdownKeys(sortBtn, sortMenu);

        // '/' focuses the search box while the directory is open.
        document.addEventListener('keydown', e => {
            if (e.key === '/' && document.activeElement && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) {
                const modal = document.getElementById('iscore-modal');
                if (modal && !modal.classList.contains('pointer-events-none') && searchInput) {
                    e.preventDefault();
                    searchInput.focus();
                }
            }
        });
    }

    function copyCode(code) {
        if (!code) return;
        // v2.9.23 (Stage 8): the row copy button wires here, and the
        // toast is shown on success (the function used to copy silently
        // and was never called from a row at all).
        const done = () => {
            window.showToast(tr('iscoreCodeCopied'), 'success');
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(code).then(done).catch(() => {});
        } else {
            done();
        }
    }

    // Delegated copy-button clicks (rows are re-rendered in chunks, so
    // one listener on the tbody covers every row, present and future).
    document.addEventListener('click', (e) => {
        const btn = e.target.closest ? e.target.closest('[data-copy-code]') : null;
        if (btn) copyCode(btn.getAttribute('data-copy-code'));
    });

    function onOpen() {
        render();
        setTimeout(() => {
            const searchInput = document.getElementById('iscore-search');
            if (searchInput) searchInput.focus();
        }, 100);
    }

    // Global Exposure
    window.IScoreDirectory = {
        records,
        render,
        onOpen,
        exportCsv,
        copyCode
    };

    // Re-render when the app language changes (updateLangUI dispatches this)
    window.addEventListener('languageUpdated', () => {
        render();
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            initListeners();
            render();
        });
    } else {
        initListeners();
        render();
    }
})();
