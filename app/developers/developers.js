// 개발자센터의 "바로 호출해 보기". 입력한 값으로 실제 /api/expiry를 불러요
const $ = (s) => document.querySelector(s);
const form = $('#try');
for (const row of document.querySelectorAll('#cats tbody tr')) form.category.add(new Option(row.cells[0].textContent));
form.category.value = '마스카라';
form.opened.value = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 오늘(한국 날짜)

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = form.querySelector('button');
  const params = new URLSearchParams([...new FormData(form)].filter(([, v]) => v));
  $('#req').textContent = `GET /api/expiry?${decodeURIComponent(params)}`;
  $('#res').textContent = '불러오는 중…'; $('#out').hidden = false; btn.disabled = true;
  try {
    const r = await fetch(`/api/expiry?${params}`);
    $('#res').textContent = `${r.status}\n${JSON.stringify(await r.json(), null, 2)}`;
  } catch { $('#res').textContent = '연결하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'; }
  finally { btn.disabled = false; }
});
