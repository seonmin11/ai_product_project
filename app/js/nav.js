// 화면 이동 기록. 휴대폰의 뒤로 가기로도 앱 안에서 이전 화면으로 돌아가게 해요 (선민 2026-12-29)
// 보고 있는 화면까지의 순서(stack)를 기준으로 삼고, 브라우저 기록은 깊이만 맞춰요.
// hist: window.history, onBack: 휴대폰의 뒤로 가기를 눌렀을 때 (false를 돌려주면 그 화면에 그대로 있어요)
export function createNav({ hist, roots, onBack, wait = 1000 }) {
  let stack = [], pending = false, timer = 0;
  const depth = () => hist.state?.d ?? 0;
  const target = () => Math.max(0, stack.length - 1);
  // 기록 이동은 바로 끝나지 않아서, 끝났다는 신호(popstate)를 받은 뒤 다시 맞춰요
  function travel(n) {
    pending = true;
    clearTimeout(timer);
    timer = setTimeout(() => { pending = false; sync(); }, wait);
    hist.go(n);
  }
  function sync() {
    if (pending) return;
    const now = depth(), want = target();
    if (now > want) return travel(want - now);
    for (let d = now + 1; d <= want; d++) hist.pushState({ d }, '');
  }
  return {
    top: () => stack.at(-1),
    under: () => stack.at(-2),
    reset(name) { stack = [name]; sync(); },
    // 이미 지나온 화면이면 거기까지 되돌아가고, 메뉴는 첫 화면 바로 위에 놓아요
    to(name) {
      const i = stack.lastIndexOf(name);
      if (i >= 0) stack.length = i + 1;
      else if (roots.includes(name) && stack.length) stack = [stack[0], name];
      else stack.push(name);
      sync();
    },
    push(name) { if (stack.at(-1) !== name) stack.push(name); sync(); },
    back() { if (stack.length > 1) stack.pop(); sync(); return stack.at(-1); },
    popstate() {
      if (pending) { pending = false; clearTimeout(timer); return sync(); }
      const now = depth(), want = target();
      if (now === want) return;
      if (now > want) return travel(want - now); // 앞으로 가기: 지난 등록 화면을 다시 열지 않아요
      if (onBack() === false) return travel(want - now);
      sync();
    },
  };
}
