# Chust

Chust는 자주 쓰는 사이트와 Gmail, YouTube를 작은 상단 메뉴에 모은 Chrome 확장 프로그램입니다. 새 탭에는 Google 검색창과 영상 배경을 표시합니다.

## 주요 기능

| 기능 | 사용 방법 |
| --- | --- |
| 빠른 메뉴 | **Alt + M**으로 열고 닫습니다. 사이트 로고를 클릭해 바로 이동하거나 **편집**에서 사이트를 추가하고 삭제합니다. |
| Gmail | 안 읽은 메일을 확인하고 발신자나 제목으로 필터링합니다. 메뉴에서 새 메일을 작성한 뒤 **Gmail에서 계속**을 눌러 Gmail 작성창에서 보냅니다. |
| YouTube | 메뉴에서 영상을 검색하거나 영상 링크를 입력해 미니 플레이어로 봅니다. |
| 새 탭 설정 | **Alt + C**로 오른쪽 설정 사이드바를 열고 닫습니다. 영상, 바로가기, 화면 모드를 설정합니다. |
| 영상 배경 | 내 영상 파일을 새 탭 배경으로 지정합니다. 설정에서 재생·일시정지, 음소거, 음량, 반복 재생, 자동재생을 조절합니다. |
| 반원 바로가기 | 새 탭과 일반 웹페이지에서 오른쪽 가장자리 버튼을 누르면 사이트 로고가 펼쳐집니다. 탭을 옮겨도 펼친 상태가 유지됩니다. 설정에서 최대 다섯 곳을 선택하고 순서를 바꿀 수 있습니다. |
| 화면 모드 | 시스템 설정, 라이트, 다크 중에서 선택합니다. |

## 설치

1. 이 저장소에서 **Code → Download ZIP**을 누르고 압축을 풉니다.
2. Chrome 주소창에서 `chrome://extensions`를 열고 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누르고 압축을 푼 폴더 안의 `extension` 폴더를 선택합니다.
4. 새 탭을 열고 `Alt + C`로 설정을 엽니다. 단축키는 `chrome://extensions/shortcuts`에서 확인하거나 변경할 수 있습니다.

Chrome 관리 화면에서는 `Alt + M`을 누르면 도구 모음에 작은 팝업이 열립니다. Chrome 127 이상에서 사용할 수 있습니다.

## Gmail과 YouTube 사용하기

**체험 모드**를 켜면 예시 메일과 YouTube 검색 결과로 화면을 둘러볼 수 있습니다. 미니 플레이어는 영상 링크를 입력하면 검색 키 없이 열 수 있습니다. 새 탭 배경은 로컬 영상 파일을 사용합니다.

- **YouTube**에서 검색어를 입력하면 공개 검색 페이지에서 영상 목록을 불러옵니다. 결과를 누르면 메뉴 안에 공식 플레이어가 열립니다. 삽입 제한이 있는 영상은 **YouTube에서 열기**를 사용하세요.
- **Gmail**을 열면 Chrome에서 로그인한 계정의 받은편지함 피드를 확인합니다. 여러 계정을 쓰면 새 탭 설정에서 계정 순서를 지정한 뒤 메뉴를 다시 엽니다. Google에서 공식적으로 피드를 지원하는 대상은 Google Workspace 계정입니다. [Gmail 피드 안내](https://developers.google.com/workspace/gmail/gmail_inbox_feed)

### 선택 사항 · API 연동

- **YouTube 검색** · Google Cloud에서 YouTube Data API v3를 활성화한 뒤, 해당 API로 제한한 키를 발급합니다. 새 탭 설정의 **서비스 연결**에서 키를 입력하고 **적용**을 누릅니다. 키는 현재 브라우저 세션에 유지됩니다. [YouTube Data API](https://developers.google.com/youtube/v3/docs/search/list)
- **Gmail 목록** · Google Cloud에서 Gmail API를 활성화하고 OAuth 동의 화면과 테스트 사용자를 설정합니다. `chrome://extensions`에 표시되는 Chust 확장 ID로 Chrome 확장 프로그램용 OAuth 클라이언트를 등록합니다. 발급된 공개 클라이언트 ID를 아래 형식으로 로컬 `extension/manifest.json`의 최상위에 추가합니다. Chust를 새로고침한 뒤 **Alt + M → Gmail → 계정 연결**을 누릅니다. [Chrome 확장 OAuth 안내](https://developer.chrome.com/docs/extensions/how-to/integrate/oauth)

```json
"oauth2": {
  "client_id": "YOUR_CLIENT_ID.apps.googleusercontent.com",
  "scopes": ["https://www.googleapis.com/auth/gmail.readonly"]
}
```

바로가기, 테마, 영상 배경은 기기에 저장됩니다. 메일 초안은 브라우저 세션에 보관되며, **Gmail에서 계속**을 누르면 작성 내용이 Gmail 작성 URL에 포함됩니다.
