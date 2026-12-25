# 운빨 망겜 RPG 체스

- 실행: `npm install && npm start` 후 http://localhost:3000
- Render: 저장소를 New > Blueprint로 연결하면 `render.yaml` 설정대로 배포된다.
- `public/index.html`: 게임 전체. RULES 구간은 서버도 같이 읽는다.
- `server.js`: 방, 턴 시간, 주사위 판정. 방은 메모리에만 있어 서버가 재시작되면 사라진다. 인스턴스는 1개로 둔다.
- 스탯 총점과 1점당 증가량: `index.html`의 `TOTAL`, `FLOOR`, `STEP`
