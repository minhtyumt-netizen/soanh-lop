# SổẢnh Lớp

Website miễn phí 100% giúp giáo viên **tự động nhận diện khuôn mặt học sinh ngay trên trình duyệt**, gom nhóm ảnh theo từng em, **xuất thư mục `.zip`**, lưu trữ & tạo **thư mục Google Drive riêng cho từng học sinh**, và gửi **link chia sẻ riêng cho phụ huynh**.

## Tính năng chính

- **Nhận diện & gom nhóm khuôn mặt AI trực tiếp trên trình duyệt** (`@vladmandic/face-api`): ảnh không bị tải lên máy chủ nhận diện bên thứ ba.
- **Nhập ảnh đa nguồn**:
  - Kéo thả ảnh lẻ hoặc cả thư mục ảnh từ máy tính.
  - Thả thẳng file **`.zip` tải từ Google Photos** (tự bỏ qua thư mục `__MACOSX` và file `.json` đi kèm).
  - Chọn ảnh trực tiếp từ **Google Drive** (Google Picker).
  - **Tìm nhanh học sinh bằng 1 ảnh chân dung**.
- **Quản lý danh sách khuôn mặt**: đặt tên, thêm ghi chú, chọn ảnh đại diện, gộp 2 nhóm giống nhau, gỡ ảnh nhận nhầm, gán ảnh thủ công, chỉnh độ nhạy gom nhóm và **sao lưu/nhập lại hồ sơ khuôn mặt (.json)**.
- **Xuất & chia sẻ linh hoạt**:
  - Xuất file `.zip` cho **từng học sinh** hoặc **cả lớp** (mỗi em 1 thư mục riêng).
  - Xuất thư mục Google Drive riêng cho từng học sinh (`SoAnh Lop / <Tên album> / <Tên học sinh>`).
  - Bật quyền xem bằng đường link (luôn hỏi xác nhận trước khi đổi quyền Google Drive) và tạo **link thư mục Drive + trang album phụ huynh + tin nhắn mẫu gửi Zalo**.

## Chạy thử trên máy

```bash
npm install
npm run dev
```

Build bản tĩnh (tự sao chép trọng số AI vào `public/models/`):

```bash
npm run build
```

## Lưu ý kết nối Google Drive (Miễn phí, không cần gắn Billing)

1. Bật `Google Drive API` (và `Google Picker API` nếu dùng nút chọn từ Drive) trên dự án Google Cloud.
2. Thêm email giáo viên vào **Auth → Audience → Test users**.
3. Tạo **OAuth Client ID (Web application)**, thêm tên miền trang web (ví dụ `https://minhtyumt-netizen.github.io`) vào **Authorized JavaScript origins**, sau đó dán mã `*.apps.googleusercontent.com` vào nút **Kết nối Google Drive** trong ứng dụng.

## Lưu ý về Google Photos

Từ 31/03/2025, Google đã gỡ quyền API cho phép ứng dụng bên thứ ba tự động đọc hoặc tạo album chia sẻ trực tiếp trong Google Photos. Vì vậy bạn chỉ cần bấm **Tải tất cả** trong album Google Photos rồi thả file `.zip` vào **SổẢnh Lớp**.
