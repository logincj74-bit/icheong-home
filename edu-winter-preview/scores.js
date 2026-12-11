const subjects = ['국어', '수학', '영어', '한국사', '탐구 1', '탐구 2', '제2외국어·한문'];
const metrics = [
  ['raw_score', '원점수'],
  ['standard_score', '표준점수'],
  ['percentile', '백분위'],
  ['grade', '등급']
];

const scoreColumns = 'exam_id,subject,raw_score,standard_score,percentile,grade';
const allowsElective = subject => subject !== '영어' && subject !== '한국사';
const inquiry = subject => subject === '탐구 1' || subject === '탐구 2';
const normalizeElective = value => value.replace(/\s/g, '');

export function trendRows(exams, scores, subject, metric, provider = '') {
  return exams.filter(exam => !provider || exam.provider === provider)
    .slice(0, 3).reverse().map(exam => {
      const score = scores.find(item => item.exam_id === exam.id && item.subject === subject);
      return {...exam, value: score?.[metric] ?? null, elective: score?.elective ?? null};
    });
}

const sampleExams = [26, 19, 12].map((day, index) => ({
  id: String(day), exam_date: '2026-12-' + day, provider: '예시 시행기관',
  title: '윈터 연습 모의고사', round_no: 3 - index
}));
const sampleScores = sampleExams.map((exam, i) => ({
  exam_id: exam.id, subject: '국어', raw_score: 82 - i * 7,
  standard_score: 124 - i * 4, percentile: 88 - i * 6, grade: 2 + i
}));

export function setupScores(db, el) {
  const msg = text => {el('scoreStatus').textContent = text;};
  const examSelect = el('scoreExam'), subjectSelect = el('scoreSubject');
  const trendSubject = el('trendSubject'), trendMetric = el('trendMetric');
  const providerSelect = el('trendProvider'), form = el('scoreForm');
  const electiveInput = el('scoreElective');
  const electiveField = el('scoreElectiveField');
  let electiveAvailable = false;
  let owner = null, exams = [], scores = [], demo = false, pending = false, revision = 0;

  function options(select, entries, value = select.value) {
    select.replaceChildren(...entries.map(([key, label]) => new Option(label, key)));
    if (entries.some(([key]) => key === value)) select.value = value;
  }

  const subjectOptions = subjects.map(name => [name, name]);
  options(subjectSelect, subjectOptions);
  options(trendSubject, subjectOptions);
  options(trendMetric, metrics.map(([key, label]) => [key, label]), 'percentile');

  function renderTrend() {
    const metric = trendMetric.value;
    const rows = trendRows(exams, scores, trendSubject.value, metric, providerSelect.value);
    const container = el('trendRows');
    container.replaceChildren();
    if (!rows.length) {
      container.textContent = '시험을 등록하면 최근 3회 비교가 표시됩니다.';
      return;
    }
    const maximum = metric === 'grade' ? 9 : metric === 'percentile' ? 100 :
      Math.max(1, ...rows.map(row => row.value ?? 0));
    for (const row of rows) {
      const item = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = [row.exam_date, row.provider, row.title, row.round_no + '회', row.elective].filter(Boolean).join(' · ');
      const value = document.createElement('strong');
      value.textContent = row.value === null ? '미입력' : String(row.value) + (metric === 'grade' ? '등급' : '');
      item.append(label, value);
      if (row.value !== null) {
        const track = document.createElement('div');
        track.className = 'trend-track';
        track.setAttribute('aria-hidden', 'true');
        const bar = document.createElement('div');
        bar.style.width = (metric === 'grade' ? 10 - row.value : row.value) / maximum * 100 + '%';
        track.append(bar);
        item.append(track);
      }
      container.append(item);
    }
  }

  function fillScore() {
    const row = scores.find(score => score.exam_id === examSelect.value && score.subject === subjectSelect.value);
    for (const [key] of metrics) form.elements[key].value = row?.[key] ?? '';
    electiveField.hidden = !(demo || electiveAvailable) || !allowsElective(subjectSelect.value);
    electiveInput.disabled = electiveField.hidden;
    electiveInput.value = electiveField.hidden ? '' : row?.elective ?? '';
    el('deleteScore').disabled = !row || pending;
    el('saveScore').disabled = !examSelect.value || pending;
  }

  function render() {
    el('scoreForm').hidden = !exams.length || (!owner && !demo);
    el('scoreDemo').hidden = !!owner || demo;
    el('scoreHint').textContent = demo ? '연습용 예시입니다. 입력값은 이 화면에서만 유지됩니다.' :
      owner ? '시험을 선택해 성적표에 표시된 항목만 입력하세요.' : '로그인하면 내 기록을 저장할 수 있습니다.';
    options(examSelect, exams.map(e => [e.id, [e.exam_date, e.provider, e.title, e.round_no + '회'].join(' · ')]));
    options(providerSelect, [['', '전체 기관'], ...[...new Set(exams.map(e => e.provider))].map(name => [name, name])]);
    fillScore();
    renderTrend();
  }

  examSelect.onchange = subjectSelect.onchange = fillScore;
  trendSubject.onchange = trendMetric.onchange = providerSelect.onchange = renderTrend;
  el('scoreDemo').onclick = () => {
    demo = true;
    exams = sampleExams;
    scores = sampleScores.map(row => ({...row}));
    render();
  };

  async function save(remove = false) {
    if (pending || (!owner && !demo) || !examSelect.value) return;
    const version = revision;
    const row = {exam_id: examSelect.value, user_id: owner, subject: subjectSelect.value};
    for (const [key] of metrics) {
      const value = form.elements[key].value;
      row[key] = value === '' ? null : Number(value);
    }
    if (!remove && metrics.every(([key]) => row[key] === null)) {
      msg('점수나 등급을 하나 이상 입력하세요. 등록한 성적을 지우려면 삭제를 선택하세요.');
      return;
    }
    if (!remove && (demo || electiveAvailable)) {
      row.elective = allowsElective(row.subject) ? electiveInput.value.trim() || null : null;
      if (row.elective && [...row.elective].length > 40) {
        msg('선택과목명은 40자 이내로 입력하세요.');
        return;
      }
      if (row.elective && inquiry(row.subject) && scores.some(score =>
        score.exam_id === row.exam_id && score.subject !== row.subject && inquiry(score.subject) &&
        score.elective && normalizeElective(score.elective) === normalizeElective(row.elective)
      )) {
        msg('탐구 1과 탐구 2에 같은 과목을 저장할 수 없습니다.');
        return;
      }
    }
    pending = true;
    el('saveScore').disabled = el('deleteScore').disabled = true;
    try {
      if (!demo) {
        const table = db.from('edu_scores');
        const result = remove ? await table.delete().match({
          exam_id: row.exam_id, subject: row.subject, user_id: owner
        }) : await table.upsert(row, {onConflict: 'exam_id,subject'});
        if (result.error) throw result.error;
      }
      if (version !== revision) return;
      scores = scores.filter(score => score.exam_id !== row.exam_id || score.subject !== row.subject);
      if (!remove) scores.push(row);
      trendSubject.value = row.subject;
      msg(remove ? '과목 성적을 삭제했습니다.' : demo ? '연습 성적을 반영했습니다.' : '과목 성적을 저장했습니다.');
    } catch (error) {
      if (version === revision) {
        if (error.code === '23505' && inquiry(row.subject) && row.elective) {
          msg('탐구 1과 탐구 2에 같은 과목을 저장할 수 없습니다. 과목을 맞바꾸려면 한쪽 과목명을 비워 먼저 저장하세요.');
        } else if (error.code === '23514') {
          msg('선택과목명과 점수 범위를 확인하세요.');
        } else {
          msg('성적을 처리하지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.');
        }
        return;
      }
    } finally {
      pending = false;
      el('saveScore').disabled = !examSelect.value;
      el('deleteScore').disabled = !scores.some(score => score.exam_id === examSelect.value && score.subject === subjectSelect.value);
    }
    if (version === revision) render();
  }

  form.onsubmit = event => {event.preventDefault(); return save();};
  el('deleteScore').onclick = () => {
    if (confirm('선택한 시험의 이 과목 성적을 삭제할까요?')) return save(true);
  };

  render();
  return async (user, records = []) => {
    const version = ++revision;
    owner = user?.id ?? null;
    demo = false;
    electiveAvailable = false;
    exams = [];
    scores = [];
    msg('');
    render();
    if (!owner || !records.length) return;
    const account = owner;
    let result = await db.from('edu_scores').select(scoreColumns + ',elective').eq('user_id', account);
    const missingElective = ['42703', 'PGRST204'].includes(result.error?.code) &&
      /\belective\b/i.test(result.error?.message ?? '');
    if (version !== revision) return;
    if (missingElective) {
      result = await db.from('edu_scores').select(scoreColumns).eq('user_id', account);
    }
    if (version !== revision) return;
    if (result.error) {
      exams = [];
      render();
      msg('성적을 불러오지 못했습니다. 새로고침해 다시 시도하세요.');
      return;
    }
    electiveAvailable = !missingElective;
    exams = records;
    scores = result.data;
    render();
  };
}
