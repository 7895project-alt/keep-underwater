# KEEP UNDERWATER

해마의 대답을 AI API로 만드는 실행용 프로젝트예요. 설치할 패키지는 없고 Node.js 18 이상만 있으면 돼요. 기본 설정은 구글 Gemini API 무료 등급이에요.

## 실행

1. https://aistudio.google.com 에 구글 계정으로 들어가서 Get API key로 API 키를 만들어요. 결제 정보를 등록하지 않으면 무료 등급으로만 동작해요.
2. `.env.example`을 복사해 `.env`로 이름을 바꾸고 키를 넣어요.

   ```
   AI_PROVIDER=gemini
   GEMINI_API_KEY=여기에_키
   HAEMA_MODEL=gemini-3.5-flash-lite
   PORT=3000
   ```

3. 실행해요.

   ```
   node server.js
   ```

4. 브라우저에서 http://localhost:3000 을 열어요. 터미널에 `해마 AI: gemini / gemini-3.5-flash-lite`가 보이면 연결된 거예요.

## 구조

- `public/index.html` 화면 전체. 해마의 대답이 필요하면 `/api/haema`로 요청하고, 대답을 글자 단위로 받아 화면에 띄워요.
- `server.js` 화면을 내려주고, `/api/haema` 요청을 받아 AI API를 대신 호출해요. API 키는 서버에만 있고 브라우저로 나가지 않아요.

## 설정

| 값 | 뜻 |
|---|---|
| `AI_PROVIDER` | `gemini` 또는 `claude` |
| `GEMINI_API_KEY` | Gemini API 키 |
| `ANTHROPIC_API_KEY` | Claude API 키 (`AI_PROVIDER=claude`일 때) |
| `HAEMA_MODEL` | 모델. Gemini는 `gemini-3.5-flash-lite`(빠름), `gemini-3.8-flash`(느리지만 더 똑똑함) 등, Claude는 `claude-haiku-5-5` 등 |
| `HAEMA_THINKING` | Gemini 생각 단계. `minimal`(가장 빠름), `low`, `medium`, `high`. flash-lite 기본 minimal, 그 외 기본 low. gemini-3.8-flash는 minimal을 지원하지 않아요 |
| `HAEMA_PER_MINUTE` | 한 접속자가 1분에 보낼 수 있는 요청 수. 기본 20 |
| `PORT` | 포트. 기본 3000 |

## 주의

- Gemini 무료 등급에 보낸 내용은 구글의 제품 개선에 쓰일 수 있어요. 시연할 때는 실제 개인 이야기가 아닌 테스트 문장을 쓰세요.
- 무료 등급은 분당, 하루당 요청 수 제한이 있어요. 한도에 걸리면 화면에 안내가 뜨고 해마가 정해 둔 말로 답해요. 그럴 때는 잠시 뒤에 다시 하거나 `HAEMA_MODEL`을 Flash-Lite 모델로 바꿔 보세요.
- `.env`는 깃허브에 올리지 마세요. `.gitignore`에 들어 있어요.
- 로그인, 결제, 기록 저장은 브라우저 안에서만 동작하는 테스트 기능이에요.

## 인터넷에 올리기 (Render 무료)

1. GitHub에 새 저장소를 만들고 이 폴더의 파일을 올려요. `.env`는 올리지 않아요.
2. https://render.com 에 GitHub 계정으로 가입해요.
3. New → Blueprint를 누르고 방금 만든 저장소를 고르면 `render.yaml`을 읽어서 설정이 채워져요.
4. `GEMINI_API_KEY` 값을 물어보면 키를 붙여 넣고 Apply를 눌러요.
5. 배포가 끝나면 `https://keep-underwater-xxxx.onrender.com` 같은 주소가 생겨요. 이 주소가 제출할 링크예요.
6. `주소/health`를 열어서 `"key":true`가 보이면 키가 제대로 들어간 거예요.

무료 서버는 15분 동안 아무도 접속하지 않으면 잠들고, 다음 접속 때 깨어나는 데 1분쯤 걸려요. 발표나 채점 전에 한 번 미리 열어 두세요.

공개 링크라서 누구나 해마와 대화할 수 있고, 그만큼 내 Gemini 무료 한도를 써요. 접속자마다 1분에 20번으로 막아 두었어요.
