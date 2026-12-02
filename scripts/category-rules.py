#!/usr/bin/env python3
"""Excel library of news-category rules  <->  config/categories.json

  python3 scripts/category-rules.py export   write config/category-rules.xlsx from categories.json
  python3 scripts/category-rules.py import   read config/category-rules.xlsx and rewrite categories.json
  python3 scripts/category-rules.py check    make sure the workbook and categories.json say the same thing
                                             (skipped when openpyxl is not installed)

The workbook is meant to be edited by hand in Excel. categories.json is what the site reads.
"""
import json, os, sys

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
JSON_PATH = os.path.join(ROOT, 'config', 'categories.json')
XLSX_PATH = os.path.join(ROOT, 'config', 'category-rules.xlsx')
TESTS_PATH = os.path.join(ROOT, 'config', 'headline-tests.json')

try:
    import openpyxl
    from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
    from openpyxl.worksheet.datavalidation import DataValidation
    from openpyxl.formatting.rule import FormulaRule
    from openpyxl.utils import get_column_letter
except ImportError:
    openpyxl = None

STRENGTH_LABELS = {'decides': 'Decides', 'strong': 'Strong', 'weak': 'Weak'}
STRENGTH_KEYS = {v.lower(): k for k, v in STRENGTH_LABELS.items()}
MAX_WORDS = 4

FONT = 'Arial'


# --------------------------------------------------------------------------- helpers
def flags(k):
    i = 0
    while i < len(k) and k[i] in '~=#!':
        i += 1
    f = k[:i]
    return k[i:], '=' in f, '~' in f, '!' in f


def strength_of(weak, force):
    return 'decides' if force else ('weak' if weak else 'strong')


def keyword_from_row(word, strength, exact):
    return ('!' if strength == 'decides' else '') + ('~' if strength == 'weak' else '') + ('=' if exact else '') + word


# --------------------------------------------------------------------------- export
def export_xlsx():
    cfg = json.load(open(JSON_PATH, encoding='utf-8'))
    cats = cfg['categories']
    names = [c['name'] for c in cats]
    wb = openpyxl.Workbook()

    thin = Side(style='thin', color='D0D0D8')
    head_fill = PatternFill('solid', fgColor='1F2937')
    head_font = Font(name=FONT, bold=True, color='FFFFFF', size=10)
    body = Font(name=FONT, size=10)
    bold = Font(name=FONT, size=10, bold=True)
    wrap = Alignment(wrap_text=True, vertical='top')
    input_fill = PatternFill('solid', fgColor='FFF9DB')

    def header(ws, row, titles, widths):
        for i, (t, w) in enumerate(zip(titles, widths), 1):
            c = ws.cell(row=row, column=i, value=t)
            c.font, c.fill = head_font, head_fill
            c.alignment = Alignment(wrap_text=True, vertical='center')
            ws.column_dimensions[get_column_letter(i)].width = w
        ws.row_dimensions[row].height = 32

    # ---- Read me
    ws = wb.active
    ws.title = 'Read me'
    ws.sheet_view.showGridLines = False
    ws.column_dimensions['A'].width = 3
    ws.column_dimensions['B'].width = 30
    ws.column_dimensions['C'].width = 16
    ws.column_dimensions['D'].width = 90
    ws['B2'] = 'Vaagai Media: news category rules library'
    ws['B2'].font = Font(name=FONT, size=16, bold=True)
    lines = [
        ('What this is', 'Every news post is given a category (Tamil Nadu, Politics, Crime, Cinema...) by matching its words against the rows in the "Rules" sheet. Edit the rows, send the file back, and the site uses your rules.'),
        ('How a row works', 'A row fires when EVERY word in it appears in the post. One word = a single-word rule. Two, three or four words = a combination: all of them must be present (anywhere, any order). A cell can hold alternatives separated by | , for example  TVK | DMK | BJP  means any one of these.'),
        ('How strong?', '"Decides" = if the row fires, the post goes to this category, whatever else it contains. If several Decides rows fire, the one with MORE words wins (a 3-word row beats a 1-word row); on a tie, the category higher up in the Categories sheet wins.'),
        ('', '"Strong" = one full clue for the category. "Weak" = half a clue (an ambiguous word such as court or police). A category needs at least one full clue before it can win, so a single weak word never decides alone. The category with the most clues wins, after Decides rows are applied.'),
        ('Exact capitals', 'Yes = the word only matches when written exactly like that, e.g.  ED  (the agency) but not  ed.  Leave No for normal matching.'),
        ('Whole words only', 'Words match whole words: road matches "road" and "Road" but not "roadshow" or "broad". Add the plural or other forms as their own words (road | roads).'),
        ('Language', 'English rows match English text. Tamil rows match Tamil text anywhere inside a word (no word-boundary check) and can only be single words, Strong or Weak.'),
        ('Other sheets', 'Categories: names, colours and how heavy each category counts (Weight). Lead titles: words such as Singer or Actor that, at the very start of a post, give Cinema an extra clue. Settings: what to do when nothing matches. Test headlines: example headlines with the category each should get; they are checked against the real classifier before changes go live.'),
        ('Examples', 'Row:  Crime | TVK | functionary | arrested | Decides   means a post with TVK and functionary and arrested is always Crime.   Row:  Politics | DMK | | | Decides   means any post with DMK is Politics (unless a longer Decides row fires).'),
        ('Changing a rule', 'Edit or add rows in the Rules sheet. Choose the category and strength from the drop-downs. Keep one row per rule. Do not rename the "Slug" column in Categories.'),
    ]
    r = 4
    for k, v in lines:
        ws.cell(row=r, column=2, value=k).font = bold
        c = ws.cell(row=r, column=4, value=v)
        c.font, c.alignment = body, wrap
        ws.cell(row=r, column=2).alignment = Alignment(vertical='top')
        ws.row_dimensions[r].height = max(30, 15 * (len(v) // 95 + 1))
        r += 1
    r += 1
    ws.cell(row=r, column=2, value='Rules per category').font = bold
    r += 1
    for i, t in enumerate(['Category', 'Rules', 'Of which Decides'], 2):
        c = ws.cell(row=r, column=i, value=t)
        c.font, c.fill = head_font, head_fill
    first = r + 1
    for n in names:
        r += 1
        ws.cell(row=r, column=2, value=n).font = body
        c = ws.cell(row=r, column=3, value=f'=COUNTIF(Rules!$A:$A,B{r})')
        c.font = body
        c = ws.cell(row=r, column=4, value=f'=COUNTIFS(Rules!$A:$A,B{r},Rules!$F:$F,"Decides")')
        c.font = body
        c.alignment = Alignment(horizontal='left')
    r += 1
    ws.cell(row=r, column=2, value='Total').font = bold
    c = ws.cell(row=r, column=3, value=f'=SUM(C{first}:C{r-1})'); c.font = bold
    c = ws.cell(row=r, column=4, value=f'=SUM(D{first}:D{r-1})'); c.font = bold
    c.alignment = Alignment(horizontal='left')

    # ---- Categories
    wc = wb.create_sheet('Categories')
    header(wc, 1, ['Order', 'Name', 'Slug (do not change)', 'Tamil name', 'Full name (optional)', 'Weight', 'Colour', 'Max clues (optional)'],
           [8, 18, 22, 18, 26, 10, 12, 18])
    for i, c in enumerate(cats, 1):
        vals = [i, c['name'], c['slug'], c.get('taName', ''), c.get('fullName', ''), c['weight'], c.get('color', ''), c.get('maxEvidence')]
        for j, v in enumerate(vals, 1):
            cell = wc.cell(row=i + 1, column=j, value=v)
            cell.font = body
        wc.cell(row=i + 1, column=3).font = Font(name=FONT, size=10, color='888888')
    wc.freeze_panes = 'A2'
    n = len(cats)
    wc.cell(row=n + 3, column=2, value='Order matters: when two Decides rules tie, the category listed first wins. Weight = how heavily a clue counts for that category (higher = easier to win). Max clues caps the clues counted (used for place-name categories).').font = Font(name=FONT, size=9, italic=True, color='555555')

    # ---- Rules
    wr = wb.create_sheet('Rules')
    header(wr, 1, ['Category', 'Word 1', 'AND word 2', 'AND word 3', 'AND word 4', 'How strong?', 'Language', 'Exact capitals?', 'Note'],
           [16, 26, 24, 24, 20, 13, 11, 12, 48])
    row = 2

    def put(cat, words, strength, lang, exact, note=''):
        nonlocal row
        vals = [cat] + words + [''] * (MAX_WORDS - len(words)) + [STRENGTH_LABELS[strength], lang, 'Yes' if exact else 'No', note]
        for j, v in enumerate(vals, 1):
            c = wr.cell(row=row, column=j, value=(v if v != '' else None))
            c.font = body
        row += 1

    for c in cats:
        for k in c.get('en', []):
            w, ex, weak, force = flags(k)
            put(c['name'], [w], strength_of(weak, force), 'English', ex)
        for k in c.get('ta', []):
            w, ex, weak, force = flags(k)
            put(c['name'], [w], strength_of(weak, force), 'Tamil', ex)
    slug_to_name = {c['slug']: c['name'] for c in cats}
    for rule in cfg.get('rules', []):
        words = [' | '.join(g) for g in rule['all']]
        if len(words) > MAX_WORDS:
            raise SystemExit('rule %s has more than %d words' % (rule.get('id'), MAX_WORDS))
        put(slug_to_name[rule['category']], words, rule.get('strength', 'decides'), 'English', rule.get('exact', False), rule.get('note', ''))
    last = row - 1
    wr.freeze_panes = 'B2'
    wr.auto_filter.ref = f'A1:I{last}'
    # drop-downs (also cover 500 spare rows for new entries)
    spare = last + 500
    dv_cat = DataValidation(type='list', formula1=f'=Categories!$B$2:$B${n+1}', allow_blank=True)
    dv_str = DataValidation(type='list', formula1='"Decides,Strong,Weak"', allow_blank=True)
    dv_lang = DataValidation(type='list', formula1='"English,Tamil"', allow_blank=True)
    dv_ex = DataValidation(type='list', formula1='"Yes,No"', allow_blank=True)
    for dv, col in [(dv_cat, 'A'), (dv_str, 'F'), (dv_lang, 'G'), (dv_ex, 'H')]:
        dv.error, dv.errorTitle = 'Please pick a value from the list.', 'Not in the list'
        wr.add_data_validation(dv)
        dv.add(f'{col}2:{col}{spare}')
    # colour the strength cell so Decides rows stand out
    wr.conditional_formatting.add(f'F2:F{spare}', FormulaRule(formula=['$F2="Decides"'], fill=PatternFill('solid', bgColor='FDE2C4'), font=Font(name=FONT, bold=True, color='9A3412')))
    wr.conditional_formatting.add(f'F2:F{spare}', FormulaRule(formula=['$F2="Weak"'], fill=PatternFill('solid', bgColor='EEF0F4'), font=Font(name=FONT, color='6B7280')))
    wr.conditional_formatting.add(f'C2:E{spare}', FormulaRule(formula=['LEN(C2)>0'], fill=PatternFill('solid', bgColor='E6F0FF')))

    # ---- Lead titles
    wl = wb.create_sheet('Lead titles')
    header(wl, 1, ['Title word', 'Category', 'Extra clues'], [26, 18, 14])
    lr = cfg.get('leadRoles')
    if lr:
        for i, w in enumerate(lr['words'], 2):
            wl.cell(row=i, column=1, value=w).font = body
        wl.cell(row=2, column=2, value=slug_to_name[lr['category']]).font = body
        wl.cell(row=2, column=3, value=lr.get('boost', 1)).font = body
    wl.cell(row=1, column=5, value='A post that STARTS with one of these words followed by a name (for example "Singer Kenisha ..." or "Actor Pugazh ...") gets the extra clues for the category. Not applied when the post also has politics words. Category and Extra clues are read from row 2.').font = Font(name=FONT, size=9, italic=True, color='555555')
    wl.column_dimensions['E'].width = 80
    wl['E1'].alignment = wrap
    wl.freeze_panes = 'A2'

    # ---- Settings
    wsx = wb.create_sheet('Settings')
    header(wsx, 1, ['Setting', 'Value', 'What it does'], [44, 18, 90])
    st = [
        ('Default category for breaking posts (start with the siren emoji)', slug_to_name[cfg['fallback']], 'Used when no rule matches a breaking-news post.'),
        ('Default category for other posts', slug_to_name[cfg.get('fallbackPlain', cfg['fallback'])], 'Used when no rule matches an ordinary post (quotes, jokes, one-liners).'),
        ('Minimum score for a secondary label', cfg['secondaryMinScore'], 'A post can also appear on other category pages when its score there is at least this.'),
    ]
    for i, (a, b, c) in enumerate(st, 2):
        for j, v in enumerate((a, b, c), 1):
            cell = wsx.cell(row=i, column=j, value=v)
            cell.font = body
            cell.alignment = wrap
    dv_name = DataValidation(type='list', formula1=f'=Categories!$B$2:$B${n+1}', allow_blank=False)
    wsx.add_data_validation(dv_name)
    dv_name.add('B2:B3')
    wsx.freeze_panes = 'A2'

    # ---- Test headlines (checked by `npm test` against the real classifier)
    wt = wb.create_sheet('Test headlines')
    header(wt, 1, ['#', 'Headline', 'Expected category', 'Also acceptable (comma separated)'], [6, 90, 22, 30])
    tests = json.load(open(TESTS_PATH, encoding='utf-8')).get('cases', []) if os.path.exists(TESTS_PATH) else []
    for i, t in enumerate(tests, 1):
        vals = [i, t['text'], slug_to_name[t['expect']], ', '.join(slug_to_name[x] for x in t.get('also', []))]
        for j, v in enumerate(vals, 1):
            c = wt.cell(row=i + 1, column=j, value=(v or None))
            c.font = body
            if j == 2:
                c.alignment = wrap
    wt.freeze_panes = 'A2'
    wt.auto_filter.ref = f'A1:D{len(tests) + 1}'
    dv_t = DataValidation(type='list', formula1=f'=Categories!$B$2:$B${n+1}', allow_blank=True)
    wt.add_data_validation(dv_t)
    dv_t.add(f'C2:C{len(tests) + 500}')
    wt.cell(row=1, column=6, value='Add your own example headlines here: the headline and the category it should get. "npm test" runs every one of them through the real classifier, so a rule change that breaks one is caught before it goes live.').font = Font(name=FONT, size=9, italic=True, color='555555')
    wt.column_dimensions['F'].width = 70
    wt['F1'].alignment = wrap

    wb.move_sheet('Rules', offset=-1)  # Read me, Rules, Categories, ...
    wb.save(XLSX_PATH)
    print('wrote', XLSX_PATH, f'({last - 1} rule rows)')


# --------------------------------------------------------------------------- import
def read_workbook():
    wb = openpyxl.load_workbook(XLSX_PATH)
    old = json.load(open(JSON_PATH, encoding='utf-8'))
    errors = []

    def val(ws, r, c):
        v = ws.cell(row=r, column=c).value
        if isinstance(v, str):
            v = v.strip()
        return v if v not in ('', None) else None

    # categories
    wc = wb['Categories']
    old_by_slug = {c['slug']: c for c in old['categories']}
    cats, name_to_slug = [], {}
    for r in range(2, wc.max_row + 1):
        name, slug = val(wc, r, 2), val(wc, r, 3)
        if not name or not slug:
            continue
        base = {k: v for k, v in old_by_slug.get(slug, {}).items() if k not in ('en', 'ta')}
        base.update({'slug': slug, 'name': name, 'weight': val(wc, r, 6)})
        for key, col in (('taName', 4), ('fullName', 5), ('color', 7), ('maxEvidence', 8)):
            v = val(wc, r, col)
            if v is None:
                base.pop(key, None)
            else:
                base[key] = v
        if not isinstance(base['weight'], (int, float)):
            errors.append(f'Categories row {r}: Weight must be a number')
        cats.append({**{k: base[k] for k in ('slug', 'name') if k in base}, **{k: v for k, v in base.items() if k not in ('slug', 'name')}, 'en': [], 'ta': []})
        name_to_slug[name] = slug
    by_slug = {c['slug']: c for c in cats}

    # rules
    wr = wb['Rules']
    rules = []
    for r in range(2, wr.max_row + 1):
        cat = val(wr, r, 1)
        words = [val(wr, r, c) for c in range(2, 2 + MAX_WORDS)]
        if not cat and not any(words):
            continue
        if cat not in name_to_slug:
            errors.append(f'Rules row {r}: category "{cat}" is not in the Categories sheet')
            continue
        # trailing empty words are fine; a gap between words is not
        filled = [w for w in words if w]
        if not filled:
            errors.append(f'Rules row {r}: no words')
            continue
        if words[0] is None:
            errors.append(f'Rules row {r}: Word 1 is empty (use Word 1 first, then the AND words)')
            continue
        strength = STRENGTH_KEYS.get(str(val(wr, r, 6) or 'Strong').lower())
        if not strength:
            errors.append(f'Rules row {r}: "How strong?" must be Decides, Strong or Weak')
            continue
        lang = str(val(wr, r, 7) or 'English').lower()
        if lang not in ('english', 'tamil'):
            errors.append(f'Rules row {r}: Language must be English or Tamil')
            continue
        exact = str(val(wr, r, 8) or 'No').lower() == 'yes'
        note = val(wr, r, 9)
        slug = name_to_slug[cat]
        if len(filled) == 1:
            alts = [a.strip() for a in str(filled[0]).split('|') if a.strip()]
            if lang == 'tamil' and strength == 'decides':
                errors.append(f'Rules row {r}: Tamil words can be Strong or Weak, not Decides')
                continue
            for a in alts:
                by_slug[slug]['en' if lang == 'english' else 'ta'].append(keyword_from_row(a, strength, exact))
        else:
            if lang == 'tamil':
                errors.append(f'Rules row {r}: Tamil words work only as single words')
                continue
            groups = [[a.strip() for a in str(w).split('|') if a.strip()] for w in filled]
            rule = {'id': 'R%03d' % (len(rules) + 1), 'category': slug, 'strength': strength, 'all': groups}
            if exact:
                rule['exact'] = True
            if note:
                rule['note'] = note
            rules.append(rule)

    # lead titles
    wl = wb['Lead titles']
    words = [val(wl, r, 1) for r in range(2, wl.max_row + 1)]
    words = [w for w in words if w]
    lead = None
    if words:
        lcat = val(wl, 2, 2)
        if lcat not in name_to_slug:
            errors.append('Lead titles: category in row 2 is not in the Categories sheet')
        else:
            lead = {'category': name_to_slug[lcat], 'boost': val(wl, 2, 3) or 1, 'words': words}

    # settings
    wsx = wb['Settings']
    fb, fbp, sec = val(wsx, 2, 2), val(wsx, 3, 2), val(wsx, 4, 2)
    for label, v in (('breaking posts', fb), ('other posts', fbp)):
        if v not in name_to_slug:
            errors.append(f'Settings: default category for {label} is not in the Categories sheet')
    if not isinstance(sec, (int, float)):
        errors.append('Settings: minimum score must be a number')
    # example headlines (new sheet 'Test headlines', or the older 'Test results' sheet)
    tests = None
    for tname in ('Test headlines', 'Test results'):
        if tname not in wb.sheetnames:
            continue
        wt = wb[tname]
        hdr = None
        for r in range(1, min(wt.max_row, 30) + 1):
            cells = [str(wt.cell(row=r, column=c).value or '').lower() for c in range(1, 9)]
            if any('headline' in x for x in cells) and any('expected' in x for x in cells):
                hdr = (r, cells)
                break
        if not hdr:
            continue
        r0, cells = hdr
        hc = next(i for i, x in enumerate(cells, 1) if 'headline' in x)
        ec = next(i for i, x in enumerate(cells, 1) if 'expected' in x)
        ac = next((i for i, x in enumerate(cells, 1) if 'also' in x), None)
        tests = []
        for r in range(r0 + 1, wt.max_row + 1):
            text, exp = val(wt, r, hc), val(wt, r, ec)
            if not text:
                continue
            if exp not in name_to_slug:
                errors.append(f'{tname} row {r}: expected category "{exp}" is not in the Categories sheet')
                continue
            also = []
            if ac and val(wt, r, ac):
                for nm in str(val(wt, r, ac)).split(','):
                    nm = nm.strip()
                    if nm and nm not in name_to_slug:
                        errors.append(f'{tname} row {r}: "{nm}" is not a category')
                    elif nm:
                        also.append(name_to_slug[nm])
            case = {'text': str(text), 'expect': name_to_slug[exp]}
            if also:
                case['also'] = also
            tests.append(case)
        break

    if errors:
        raise SystemExit('Problems found in the workbook:\n  ' + '\n  '.join(errors))

    cfg = {'_comment': old['_comment'], 'fallback': name_to_slug[fb], 'secondaryMinScore': sec, 'categories': cats, 'fallbackPlain': name_to_slug[fbp]}
    if rules:
        cfg['rules'] = rules
    if lead:
        cfg['leadRoles'] = lead
    for c in cats:
        if not c['ta']:
            c.pop('ta')
    return cfg, tests


def import_xlsx():
    cfg, tests = read_workbook()
    with open(JSON_PATH, 'w', encoding='utf-8') as f:
        json.dump(cfg, f, ensure_ascii=False, indent=1)
        f.write('\n')
    if tests is not None:
        with open(TESTS_PATH, 'w', encoding='utf-8') as f:
            json.dump({'_comment': 'Example headlines and the category each should get. Edited in the Test headlines sheet of config/category-rules.xlsx; run by npm test.', 'cases': tests}, f, ensure_ascii=False, indent=1)
            f.write('\n')
        print('wrote', TESTS_PATH, f'({len(tests)} headlines)')
    print('wrote', JSON_PATH, f"({sum(len(c['en']) + len(c.get('ta', [])) for c in cfg['categories'])} single words, {len(cfg.get('rules', []))} combinations)")


# --------------------------------------------------------------------------- check
def canon(cfg):
    out = {'fallback': cfg['fallback'], 'fallbackPlain': cfg.get('fallbackPlain', cfg['fallback']), 'secondaryMinScore': cfg['secondaryMinScore'], 'leadRoles': cfg.get('leadRoles')}
    out['categories'] = [{**{k: v for k, v in c.items() if k not in ('en', 'ta')}, 'en': sorted(c.get('en', [])), 'ta': sorted(c.get('ta', []))} for c in cfg['categories']]
    out['rules'] = sorted(json.dumps({k: v for k, v in r.items() if k != 'id'}, sort_keys=True, ensure_ascii=False) for r in cfg.get('rules', []))
    return json.dumps(out, sort_keys=True, ensure_ascii=False)


def check():
    if openpyxl is None:
        print('category rules workbook check skipped (openpyxl not installed)')
        return 0
    if not os.path.exists(XLSX_PATH):
        print('config/category-rules.xlsx is missing: run  python3 scripts/category-rules.py export')
        return 1
    cfg_x, tests_x = read_workbook()
    a = canon(cfg_x)
    b = canon(json.load(open(JSON_PATH, encoding='utf-8')))
    tj = json.load(open(TESTS_PATH, encoding='utf-8')).get('cases', []) if os.path.exists(TESTS_PATH) else []
    if tests_x is not None and json.dumps(tests_x, sort_keys=True) != json.dumps(tj, sort_keys=True):
        a += ' [tests differ]'
    if a != b:
        print('config/category-rules.xlsx and config/categories.json differ. After editing categories.json run  python3 scripts/category-rules.py export;  after editing the workbook run  python3 scripts/category-rules.py import')
        return 1
    print('category rules workbook matches categories.json')
    return 0


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'check':
        sys.exit(check())
    if openpyxl is None:
        sys.exit('openpyxl is needed (pip install openpyxl)')
    if cmd == 'export':
        export_xlsx()
    elif cmd == 'import':
        import_xlsx()
    else:
        sys.exit(__doc__)
