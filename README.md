# chess

- 실행: `npm install && npm start` 후 http://localhost:3000
- Render: 저장소를 New > Blueprint로 연결하면 `render.yaml` 설정대로 배포된다.
- `public/index.html`: 게임 전체. RULES 구간은 서버도 같이 읽는다.
- `server.js`: 방, 턴 시간, 주사위 판정. 방은 메모리에만 있어 서버가 재시작되면 사라진다. 인스턴스는 1개로 둔다.
- `accounts.js`: 가입, 로그인, 전적, 프리셋 5칸. 환경변수 `GIST_ID`, `GIST_TOKEN`이 있으면 그 Gist의 `luck-rpg-chess.json`에 저장하고, 없으면 `data/db.json`에 저장한다(Render 무료 서버는 재시작하면 지워짐).
- 상태 확인: `/api/health`에 `"ok":true`, `"store":"gist"`가 나오면 정상.
- 앱 설치(PWA): `public/manifest.webmanifest`, `public/sw.js`, `public/icon-*.png`. https 주소에서만 설치된다.
- 스탯 총점과 1점당 증가량: `index.html`의 `TOTAL`, `FLOOR`, `STEP`
