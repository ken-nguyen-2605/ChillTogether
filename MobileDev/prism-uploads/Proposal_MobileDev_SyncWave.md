# **ĐỀ XUẤT ĐỒ ÁN MÔN PHÁT TRIỂN ỨNG DỤNG DI ĐỘNG (MOBILE DEVELOPMENT)**

**Tên dự án:** **ChillTogether** – Ứng dụng Giải trí Đa phương tiện Tích hợp Tương tác Nhóm Thời gian thực (Social Music & Video Streaming)

# **1\. Phân tích Bài toán & Thu thập Yêu cầu (Problem Analysis & Requirements Elicitation)**

## **1.1. Phát biểu bài toán (Problem Statement)**

Hiện nay, nhu cầu thưởng thức âm nhạc và xem video trực tuyến cùng bạn bè (co-listening / co-watching) ngày càng phổ biến, đặc biệt trong giới trẻ và các nhóm làm việc/học tập từ xa. Tuy nhiên, trải nghiệm hiện tại trên thiết bị di động đang bị phân mảnh nghiêm trọng:

* Người dùng phải mở song song một ứng dụng nhắn tin (Messenger, Zalo, Telegram) và một ứng dụng phát nội dung (Spotify, YouTube), gây bất tiện khi chuyển đổi qua lại.  
* Tính năng nghe chung hiện có (như Spotify Jam) thiếu không gian trò chuyện trực tiếp (in-app group chat) và không hỗ trợ video.  
* Các nền tảng hỗ trợ Watch Party trên di động (như Discord) tiêu tốn nhiều tài nguyên, giao diện phức tạp và gặp vấn đề lệch nhịp (desynchronization) khi đường truyền mạng di động (4G/5G) không ổn định.

**Giải pháp:** **ChillTogether** là ứng dụng di động "All-in-One" kết hợp dịch vụ streaming nhạc/video với phòng chat nhóm thời gian thực, cho phép các thành viên trong nhóm nghe nhạc đồng bộ (Group Music Session) và tổ chức phòng chiếu chung (Watch Party) ngay trong giao diện trò chuyện với độ trễ cực thấp.

## **1.2. Các bên liên quan (Stakeholders)**

* **Người dùng cuối (End Users):** Người nghe nhạc/xem video cá nhân, người tạo phòng (Host/DJ) và thành viên tham gia phòng chat (Participants).  
* **Nhà sáng tạo nội dung / Cung cấp media (Content Providers):** Nguồn cung cấp luồng âm thanh và video thông qua hệ thống lưu trữ hoặc API đối tác.  
* **Quản trị viên hệ thống (System Administrators):** Quản lý hạ tầng máy chủ streaming, kiểm duyệt nội dung và giám sát tải hệ thống WebSocket.

## **1.3. Chân dung người dùng (User Personas)**

* **Persona 1: Minh Tuấn (20 tuổi, Sinh viên CNTT)**  
  * **Thói quen:** Thường xuyên học nhóm trực tuyến ban đêm và muốn nghe chung một playlist nhạc Lofi hoặc xem các video phân tích kỹ thuật/giải trí cùng nhóm bạn thân.  
  * **Nỗi đau (Pain points):** Gửi link qua chat khiến mỗi người bấm phát ở một thời điểm khác nhau, không thể bàn luận đúng khoảnh khắc đang diễn ra trong video.  
* **Persona 2: Ngọc Anh (21 tuổi, Sinh viên Kinh tế)**  
  * **Thói quen:** Có mối quan hệ yêu xa và nhóm bạn thân khác trường; thích vừa xem MV ca nhạc/vlog vừa nhắn tin thả biểu tượng cảm xúc (reactions).  
  * **Nỗi đau (Pain points):** Các công cụ Watch Party trên web không hoạt động mượt trên điện thoại, không thể vừa thu nhỏ video vừa lướt tin nhắn cũ trong nhóm.

## **1.4. Phương pháp thu thập yêu cầu & Phân tích đối thủ (Requirements Elicitation & Competitor Analysis)**

* **Khảo sát & Phỏng vấn (Surveys & Interviews):** Thực hiện khảo sát nhanh trên 50 sinh viên đại học về thói quen chia sẻ media trong group chat:  
  * 84% thường xuyên gửi link nhạc/video vào nhóm chat nhưng chỉ 35% các thành viên bấm vào xem ngay lập tức.  
  * 78% mong muốn có tính năng phát nhạc/video tự động đồng bộ ngay trong khung chat mà không cần thoát ứng dụng.  
* **Phân tích đối thủ cạnh tranh (Competitor App Analysis):**

| Tiêu chí | Spotify (Jam) | Discord (Activities) | Rave | ChillTogether (Đề xuất) |
| :---- | :---- | :---- | :---- | :---- |
| Streaming Nhạc & Video gốc | Chỉ Nhạc | Phụ thuộc bên thứ 3 | Phụ thuộc WebView | Tích hợp cả Nhạc & Video gốc (Native) |
| Group Chat tích hợp | Không có | Rất mạnh nhưng phức tạp | Chỉ có chat trong phòng tạm | Group Chat bền vững (Persistent Chat) |
| Tối ưu hóa Mobile & Pin | Tốt | Nặng, hao pin nhanh | Giao diện rối, nhiều quảng cáo | Nhẹ, hỗ trợ Background Audio & PiP |
| Cơ chế đồng bộ (Sync) | Tốt | Dễ trễ khi mạng yếu | Hay bị lỗi tải trang | Đồng bộ qua NTP \+ WebSocket (\< 200ms) |

# **2\. Đặc tả Yêu cầu Chức năng (Functional Requirements Specification)**

## **2.1. Sơ đồ Ca sử dụng (Use Case Diagram)**

* **Tác nhân (Actors):** Người dùng cá nhân (User), Chủ phòng (Host/DJ), Thành viên nhóm (Group Participant).  
* **Các Use Case chính:**  
  * UC01: Đăng nhập / Quản lý hồ sơ cá nhân.  
  * UC02: Tìm kiếm & Phát Nhạc/Video cá nhân (Adaptive HLS Streaming).  
  * UC03: Nhắn tin & Tương tác trong Group Chat.  
  * UC04: Bắt đầu/Tham gia Phiên Nghe Nhạc Nhóm (Group Music Session) – bao gồm Đồng bộ hàng đợi phát (Shared Queue).  
  * UC05: Tổ chức/Tham gia Watch Party Video – bao gồm Đồng bộ khung hình (Frame Sync) và mở rộng Gửi biểu tượng cảm xúc bay (Floating Live Reactions).

## **2.2. Đặc tả Use Case / User Stories & Tiêu chí Chấp nhận (Acceptance Criteria)**

* **US01 – Phát nhạc đồng bộ trong Group Chat (Group Music Session)**  
  * **Mô tả:** Là một thành viên trong nhóm chat, tôi muốn bật một bài hát để tất cả thành viên đang trực tuyến trong nhóm đều nghe thấy cùng một đoạn nhạc tại cùng một thời điểm và có thể cùng thêm bài vào danh sách chờ (Shared Queue).  
  * **Tiêu chí chấp nhận (Testable Acceptance Criteria):**  
    * Khi Host bấm Play hoặc Pause, trạng thái trình phát của tất cả thành viên trong phòng cập nhật trong vòng \<= 300ms.  
    * Độ lệch thời gian phát (Playback Offset Drift) giữa các thiết bị trong cùng phòng không vượt quá 200ms.  
    * Bất kỳ thành viên nào được cấp quyền đều có thể thêm bài hát vào Shared Queue, và danh sách cập nhật tức thời trên mọi thiết bị.  
* **US02 – Tổ chức Watch Party xem Video trong Group Chat**  
  * **Mô tả:** Là một Host trong nhóm chat, tôi muốn mở một phòng Watch Party chiếu video để mọi người vừa xem chung khung hình vừa nhắn tin và thả cảm xúc bay trên màn hình.  
  * **Tiêu chí chấp nhận (Testable Acceptance Criteria):**  
    * Khi Host tua (seek) video đến mốc 05:30, toàn bộ client trong phòng tự động nhảy đến mốc 05:30 (sai số \<= 500ms) và tiếp tục phát.  
    * Nếu một thành viên mới tham gia giữa chừng, ứng dụng tự động lấy timestamp hiện tại của phòng và phát ngay tại vị trí đó.  
    * Khung chat hiển thị bên dưới video (chế độ dọc) hoặc dạng lớp phủ bán trong suốt (chế độ ngang toàn màn hình) mà không làm gián đoạn khung hình video.  
* **US03 – Trình phát cá nhân & Chế độ phát nền (Personal Streaming & PiP)**  
  * **Mô tả:** Là người dùng cá nhân, tôi muốn nghe nhạc khi tắt màn hình và xem video ở chế độ hình-trong-hình (Picture-in-Picture) khi chuyển sang nhắn tin ở nhóm khác.  
  * **Tiêu chí chấp nhận (Testable Acceptance Criteria):**  
    * Nhạc tiếp tục phát khi khóa màn hình hoặc thoát ra màn hình chính, có hiển thị Media Notification kèm nút điều khiển (Play/Pause/Next).  
    * Khi đang trong Watch Party và bấm quay lại danh sách chat, video tự động thu nhỏ thành cửa sổ nổi (Mini-player / PiP) ở góc màn hình.

## **2.3. Phân loại ưu tiên MoSCoW (MoSCoW Prioritisation)**

| Mức độ ưu tiên | Danh sách tính năng |
| :---- | :---- |
| Must Have (Bắt buộc) | \* Đăng ký / Đăng nhập xác thực bằng JWT & OAuth2.\* Tìm kiếm, duyệt thư viện và phát nhạc/video cá nhân (Adaptive Streaming HLS).\* Group Chat thời gian thực (văn bản, emoji, trạng thái đang nhập).\* Group Music Session: Phát nhạc đồng bộ trong nhóm & quản lý Shared Queue.\* Watch Party: Xem video đồng bộ trong nhóm (Play/Pause/Seek sync). |
| Should Have (Nên có) | \* Chế độ Picture-in-Picture (PiP) cho video và Background Playback cho âm thanh.\* Biểu tượng cảm xúc bay trực tiếp trên màn hình video (Floating Live Reactions).\* Phân quyền trong phòng (Chỉ Host điều khiển hoặc chế độ Dân chủ \- mọi người cùng chỉnh). |
| Could Have (Có thể có) | \* Tải nhạc/video về bộ nhớ máy để nghe/xem ngoại tuyến (Offline Caching).\* Bình chọn bài hát tiếp theo (Upvote/Downvote Queue) trong Group Chat.\* Hẹn giờ tắt nhạc (Sleep Timer). |
| Won't Have (Chưa làm ở giai đoạn này) | \* Phát trực tiếp từ camera người dùng (User Live-streaming).\* Tích hợp thanh toán bản quyền DRM thương mại phức tạp (Widevine L1). |

# **3\. Yêu cầu Phi chức năng & Ràng buộc Di động (Non-Functional Requirements & Mobile Constraints)**

1. **Thời gian phản hồi & Độ trễ đồng bộ (Response Time & Latency):**  
   * Độ trễ tin nhắn chat và sự kiện điều khiển phòng (Play/Pause/Seek) qua WebSocket: \<= 150ms trên mạng 4G/Wi-Fi tiêu chuẩn.  
   * Thời gian khởi tạo luồng phát (Time-to-First-Frame) cho âm thanh/video: \<= 1.5 giây.  
   * Cơ chế tự động hiệu chỉnh lệch nhịp (Auto-resync): Nếu client bị lệch \> 300ms so với chuẩn thời gian của Host, ứng dụng tự động điều chỉnh tốc độ phát (1.05x hoặc 0.95x) hoặc nhảy khung hình để khớp lại.  
2. **Hoạt động Ngoại tuyến (Offline Behaviour):**  
   * Lưu trữ cục bộ (Local Cache) 100 tin nhắn gần nhất của mỗi nhóm chat và danh sách playlist cá nhân để xem ngay khi không có mạng.  
   * Khi rớt mạng đột ngột trong Watch Party, hiển thị trạng thái Reconnecting..., giữ nguyên khung hình đệm và tự động đồng bộ lại timestamp ngay khi có mạng trở lại trong vòng 5 giây.  
3. **Bảo mật (Security):**  
   * Toàn bộ giao tiếp API sử dụng HTTPS (TLS 1.3) và kết nối thời gian thực qua WSS (WebSocket Secure).  
   * Lưu trữ Access Token / Refresh Token trong vùng nhớ mã hóa phần cứng của thiết bị (Android Keystore / iOS Keychain).  
   * Đường dẫn stream media sử dụng Signed URLs có thời hạn (TTL \= 2 giờ) để chống đánh cắp luồng phát.  
4. **Quyền truy cập thiết bị (Mobile Permissions):**  
   * FOREGROUND\_SERVICE & FOREGROUND\_SERVICE\_MEDIA\_PLAYBACK: Duy trì phát nhạc khi tắt màn hình.  
   * POST\_NOTIFICATIONS: Hiển thị thông báo tin nhắn mới và lời mời tham gia Watch Party.  
   * READ\_MEDIA\_IMAGES / CAMERA (Tùy chọn): Chỉ yêu cầu tại thời điểm người dùng đổi ảnh đại diện hoặc gửi ảnh vào nhóm chat (Runtime Permission).  
5. **Nền tảng & Phiên bản Hệ điều hành (Platform & OS Versions):**  
   * Hỗ trợ Android 9.0 (API Level 28\) trở lên và iOS 15.0 trở lên.  
   * Hỗ trợ giao diện thích ứng (Responsive) cho cả màn hình dọc (Portrait) và màn hình ngang (Landscape), tần số quét 60Hz \- 120Hz.  
6. **Tối ưu hóa Pin & Mạng (Battery & Network Constraints):**  
   * Sử dụng giao thức HLS (HTTP Live Streaming) với Adaptive Bitrate (ABR) tự động hạ độ phân giải video (từ 1080p xuống 720p/480p) khi phát hiện người dùng chuyển từ Wi-Fi sang dữ liệu di động 4G sóng yếu.  
   * Mức tiêu thụ pin trung bình không vượt quá 8%/giờ khi nghe nhạc nền và 15%/giờ khi xem Watch Party ở độ sáng 50%.

# **4\. Thiết kế Kiến trúc Hệ thống (System Architecture Design)**

## **4.1. Kiến trúc Tổng thể (Overall System Architecture)**

Mobile Client (Flutter / Kotlin Native) giao tiếp với Backend qua 3 kênh chính:

* **REST API (HTTPS):** Kết nối tới API Gateway & Auth Server (Node.js/Express \+ PostgreSQL) để phục vụ xác thực người dùng, quản lý hồ sơ, danh mục nội dung và dữ liệu nhóm.  
* **WebSocket (WSS / Socket.IO):** Kết nối liên tục tới Realtime Sync & Chat Server (sử dụng Redis Pub/Sub) để đồng bộ phòng nghe, phát thông điệp điều khiển và truyền tải tin nhắn tức thì.  
* **HLS Streaming (.m3u8):** Phân phối luồng âm thanh và video thông qua Cloud Storage & Content Delivery Network (AWS S3 \+ CloudFront CDN).

## **4.2. Kiến trúc Bên trong Ứng dụng (In-App Architecture)**

Ứng dụng áp dụng kiến trúc **Clean Architecture kết hợp MVVM (Model \- View \- ViewModel)** chia làm 3 tầng tách biệt rõ ràng:

* **Presentation Layer (UI & ViewModel/BLoC):** Chứa các màn hình (Screens), Widgets/Views và các ViewModel quản lý trạng thái giao diện (RoomState, PlayerState, ChatState).  
* **Domain Layer (Business Logic):** Chứa các Entities (User, MediaItem, ChatMessage, SyncSession), Use Cases (SyncPlaybackUseCase, SendMessageUseCase, JoinWatchPartyUseCase) và các Repository Interfaces.  
* **Data Layer (Repositories & Data Sources):**  
  * Remote Data Source: Giao tiếp REST API (Retrofit/Dio) và quản lý kết nối WebSocket (SocketManager).  
  * Local Data Source: Lưu trữ cache ngoại tuyến bằng SQLite (Room / Drift).  
  * Media Service: Tích hợp ExoPlayer / Media3 chạy trong ForegroundService độc lập với vòng đời của màn hình.

## **4.3. Luồng Tuần tự Chính (Main Sequence Flow – Watch Party Sync)**

1. **Host App** thực hiện thao tác tua video và gửi sự kiện `emit("seek", {pos: 120s, serverTime: T0})` lên **Realtime Server**.  
2. **Realtime Server** cập nhật trạng thái phòng trong **Redis** (`pos: 120s`, `updatedAt: T1`).  
3. **Realtime Server** phát quảng bá `broadcast("sync_state", {pos: 120s, sentAt: T1})` tới tất cả **Participant Apps** trong nhóm.  
4. **Participant App** tính toán độ trễ mạng (`target = 120s + (Now - T1)`) và điều khiển **ExoPlayer** nhảy tới vị trí `target`, đồng thời tải phân đoạn HLS tương ứng từ **CDN Media Server**.

## **4.4. Lý giải Lựa chọn Công nghệ (Justified Technology Choices)**

* **Mobile App (Kotlin \+ Jetpack Compose / Flutter \+ Media3 ExoPlayer):** Khả năng render UI mượt ở 120fps, hỗ trợ đa luồng mạnh mẽ và tích hợp sâu với Android Media3 (ExoPlayer) để can thiệp chính xác vào bộ đệm và tốc độ phát nhằm phục vụ thuật toán đồng bộ.  
* **Realtime Backend (Node.js \+ Socket.IO \+ Redis Adapter):** Xử lý bất đồng bộ (Event-driven) hiệu quả cho hàng ngàn kết nối WebSocket đồng thời; Redis lưu trạng thái phòng nghe nhạc/xem phim trong RAM giúp thời gian đọc/ghi trạng thái \< 2ms.  
* **Media Streaming (FFmpeg \+ HLS \+ AWS S3/CloudFront CDN):** Chia nhỏ file nhạc/video thành các phân đoạn .ts (2 giây/chunk) giúp các thiết bị trong Watch Party có thể nhảy (seek) đến bất kỳ giây nào ngay lập tức mà không cần tải toàn bộ file.

# **5\. Thiết kế Dữ liệu & API (Data & API Design)**

## **5.1. Mô hình Dữ liệu – ERD (Data Model)**

* **USERS:** `id (PK, UUID)`, `username`, `email`, `avatar_url`, `created_at`  
* **CHAT\_GROUPS:** `id (PK, UUID)`, `name`, `avatar_url`, `created_at`  
* **GROUP\_MEMBERS:** `group_id (PK, FK)`, `user_id (PK, FK)`, `role (ADMIN/MEMBER)`, `joined_at`  
* **MESSAGES:** `id (PK, UUID)`, `group_id (FK)`, `sender_id (FK)`, `content`, `msg_type (TEXT/SYSTEM/REACTION)`, `created_at`  
* **MEDIA\_ITEMS:** `id (PK, UUID)`, `title`, `type (AUDIO/VIDEO)`, `stream_url`, `duration_ms`, `thumbnail_url`  
* **ACTIVE\_ROOMS:** `group_id (PK, FK)`, `host_user_id (FK)`, `current_media_id (FK)`, `is_playing`, `playback_pos_ms`, `updated_at_ntp`

## **5.2. Chiến lược Lưu trữ Cục bộ trên Thiết bị (Local Storage Strategy)**

* **SQLite (Room / Drift Database):** Lưu trữ có cấu trúc cho danh sách CHAT\_GROUPS, 100 MESSAGES gần nhất của mỗi nhóm, và lịch sử phát (MEDIA\_ITEMS) để hỗ trợ tìm kiếm nhanh và hiển thị tức thì khi mở app (Offline-first).  
* **EncryptedSharedPreferences / Keychain:** Lưu trữ access\_token, refresh\_token và cấu hình cá nhân.  
* **Disk Cache (ExoPlayer SimpleCache):** Lưu đệm các phân đoạn âm thanh/video đã phát (giới hạn tối đa 500MB theo cơ chế LRU \- Least Recently Used).

## **5.3. Đặc tả Hợp đồng API (API Contract – REST & WebSocket)**

### **Endpoint 1: Khởi tạo Phiên Nghe Nhạc / Watch Party**

* **Method & Path:** `POST /api/v1/groups/{groupId}/session/start`  
* **Request Body:**

```
{
  "media_id": "m_987654321",
  "session_type": "WATCH_PARTY",
  "initial_position_ms": 0,
  "permission_mode": "HOST_ONLY"
}
```

* **Response (200 OK):**

```
{
  "session_id": "sess_102938",
  "current_media": {
    "id": "m_987654321",
    "title": "Lo-fi Hip Hop Beats",
    "hls_url": "https://cdn.chilltogether.app/hls/m_987654321/master.m3u8"
  },
  "sync_state": {
    "is_playing": true,
    "playback_position_ms": 0,
    "server_timestamp_ms": 1793884950000
  },
  "queue": []
}
```

* **Error Codes:** `400 INVALID_MEDIA_ID`, `401 TOKEN_EXPIRED`, `403 NOT_GROUP_MEMBER`, `409 SESSION_ALREADY_ACTIVE`.

### **Endpoint 2: WebSocket Event – Đồng bộ hóa Trạng thái Phát**

* **Client Emit (`session:control_action`):**

```
{
  "group_id": "grp_556677",
  "action": "SEEK",
  "target_position_ms": 124500,
  "client_sent_at_ms": 1793884950100
}
```

* **Server Broadcast (`session:state_updated`):**

```
{
  "group_id": "grp_556677",
  "triggered_by": "usr_001",
  "action": "SEEK",
  "is_playing": true,
  "playback_position_ms": 124500,
  "server_timestamp_ms": 1793884950145
}
```

# **6. UI/UX Design & Mockups**

## **6.1. Information Architecture & User Flows**

**Navigation Structure:** The **ChillTogether** application utilizes a modern dark mode interface and relies on a primary Bottom Navigation Bar consisting of four main tabs: Feed, Groups, Library, and Profile.

**Primary User Flows:**

* **Join Room Flow:** From the `Feed` screen, users can browse active rooms in the "Live now" section. Tapping the "Join room" button on a room card seamlessly transitions the user directly into that active music or video session.

* **Watch Party Transition:** Upon entering a Watch Party, the user begins in a portrait split-screen mode with the video on top and chat on the bottom. Tapping the "Fullscreen" icon on the video player fluidly transitions the app into a horizontal landscape mode.

## **6.2. High-Fidelity UI Mockups**

The UI design adheres to modern design guidelines, focusing on a smooth and intuitive experience:

* **Social Feed (Homepage):** The main screen features a prominent "Live now" section displaying room cards with cover art, active participant counts (e.g., "Jess, Alex & 4 friends"), room titles ("Late night drives"), and an eye-catching purple "Join room" button. Additional sections like "Trending together" and "From your circle" help users quickly discover engaging entertainment and friend activities.

* **Music Room (Split-view):** The screen real estate is divided into two primary sections. The top portion (roughly 40% of the screen) houses the music player featuring large cover art, track information ("Midnight City"), a dynamic waveform visualizer, Play/Pause controls, and an "UP NEXT" shared queue. The bottom portion contains the "Room chat," which displays active member avatars, real-time message bubbles, and an input field. When typing, the system keyboard smoothly slides up, pushing the chat view upward to ensure content is not obscured.

* **Watch Party Video (Portrait Split-view):** The top section features a 16:9 video player integrated with a progress bar, video switch button, and a fullscreen toggle, accompanied by a prominent "LIVE SYNC" badge to emphasize real-time co-watching. The chat section below is enhanced with a quick emoji reaction bar (fire, laugh, wow, heart) allowing users to instantly react to video moments. Similar to the music room, tapping the "Message the room..." input triggers the virtual keyboard.

* **Watch Party Fullscreen (Landscape):** The video player takes over the entire screen (16:9) to maximize the cinematic experience. The "LIVE SYNC" badge remains visible in the top left corner. A key feature of this view is the semi-transparent "Live chat" overlay anchored to the right side, which allows messages to scroll without completely blocking the video content. Floating emoji reactions animate upwards from the bottom, creating a lively interactive effect. A compact "Send a live message..." input bar is conveniently located at the bottom right.

## **6.3. Component State Design**

The system explicitly defines 3 secondary states to handle network latency and initial interactions gracefully:

* **Loading State:** During synchronization, the system displays a dark screen with a purple loading spinner and the message "Syncing clock with host... Matching everyone to the same moment". Below this, skeleton loading blocks act as placeholders for the chat interface that is being fetched.

* **Empty State:** When a room is freshly created and no media has been selected, the screen displays a minimalist vinyl record illustration. The prompt "THE ROOM IS READY / What should we play?" encourages user action, paired with a primary CTA button labeled "Pick a Song or Video to Chill Together".

* **Error State:** In the event of a connection loss, a yellow warning banner appears at the top: "Connection lost / Buffering from cache. Retrying in 3s...". The video player switches to a "PLAYING FROM CACHE" state alongside a loading ring. The central error message explains, "We're finding the room," and provides a "Retry Sync" button to allow users to manually attempt reconnection.

## **6.4. Interactive Prototype & Accessibility**

* **Clickable Prototype Link:** `[Insert Figma Prototype Link Here]`

* **Accessibility Considerations:** The UI design maintains a high color contrast ratio by using white and light gray text against a deep dark background (`#0F0F14`), complying with WCAG accessibility standards. Tap targets for interactive elements (Play, Fullscreen, Send, Emoji buttons) are sized adequately (minimum $44 \times 44\text{ pt}$ per iOS HIG guidelines) for effortless touch interactions. The landscape Watch Party mode utilizes appropriate translucency and background blur (`backdrop-filter`) for the chat overlay, ensuring text remains highly readable over diverse, moving video backgrounds.

# **7\. Ma trận Truy vết Yêu cầu (Traceability Matrix)**

| Mã Yêu cầu (Req ID) | Mô tả Yêu cầu | Use Case / User Story | Màn hình UI (Screens) | Thành phần Kiến trúc & API (Architecture Components) |
| :---- | :---- | :---- | :---- | :---- |
| FR-01 | Tìm kiếm và phát nhạc/video cá nhân với luồng phát thích ứng (HLS) | UC02, US03 | HomeScreen, SearchScreen, PersonalPlayerScreen | MediaRepository, ExoPlayerService, GET /api/v1/media, CloudFront CDN |
| FR-02 | Nhắn tin nhóm thời gian thực và lưu lịch sử ngoại tuyến | UC03 | GroupListScreen, GroupChatScreen | ChatViewModel, SocketManager, RoomDatabase (SQLite), POST /api/v1/messages |
| FR-03 | Phát nhạc đồng bộ trong Group Chat & Quản lý danh sách chờ chung (Shared Queue) | UC04, US01 | GroupChatScreen (Music Banner), SharedQueueBottomSheet | SyncPlaybackUseCase, AudioSyncController, Redis State Store, WS session:state\_updated |
| FR-04 | Tổ chức Watch Party xem video đồng bộ và thả cảm xúc trực tiếp | UC05, US02 | WatchPartyScreen (Portrait Split-view & Landscape Overlay) | WatchPartyViewModel, NtpTimeSyncHelper, POST /api/v1/groups/{id}/session/start |
| NFR-01 | Phát nhạc nền và thu nhỏ video Picture-in-Picture khi chuyển màn hình | US03 | MiniPlayerOverlay, Hệ thống PiP OS & Media Notification | MediaSessionService (Foreground Service), PipController |
| NFR-02 | Tự động đồng bộ lại khi lệch nhịp \> 300ms hoặc rớt mạng tạm thời | UC04, UC05 | WatchPartyScreen (Sync Indicator Badge & Reconnect Banner) | DriftCompensationEngine (điều chỉnh Playback Speed 0.95x \- 1.05x), Socket Reconnection Manager |
