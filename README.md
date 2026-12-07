# Web Mindmap 3D

Web dùng chung cho **Vùng hoạt PWR** và **Ghi nhận và Đo lường Bức xạ**. Trên Windows, bấm đúp `start.cmd` để mở trình duyệt mặc định. Nếu web đang chạy, tệp sẽ mở lại địa chỉ đang dùng. Giữ cửa sổ lệnh khi học và nhấn `Ctrl+C` để dừng web.

Từ dòng lệnh, chạy `node serve.mjs` trong thư mục này rồi mở địa chỉ được in ra. Web ưu tiên `http://127.0.0.1:8765/` và dùng cổng dự phòng nếu cổng đó bận. Trình duyệt lưu dữ liệu riêng theo địa chỉ, nên ưu tiên mở cùng cổng để xem lại tiến độ. Máy cần Node.js 18 trở lên. Các thư viện đi kèm giúp web chạy được khi mất mạng.

## Dữ liệu và các định dạng

| Thao tác | Vị trí | Tệp |
|---|---|---|
| Chọn bộ kiến thức | **Kho dữ liệu** | PWR, Ghi nhận bức xạ hoặc dữ liệu đã nhập |
| Nhập bộ kiến thức | **Kho dữ liệu → Nhập dữ liệu JSON** | JSON theo `data/example.json` hoặc JSON đã xuất từ các bản mindmap trước |
| Xuất toàn bộ | **Xuất → Xuất dữ liệu đồ thị** | JSON gồm kiến thức, thiết đặt và tiến độ |
| Mở ghi chú trong Obsidian | **Xuất → Xuất thư mục Obsidian** | ZIP gồm ghi chú Markdown theo lớp, trang mục lục và wikilink |
| Sao lưu thiết đặt và tiến độ | **Xuất → Sao lưu thiết đặt** | JSON nhẹ, gắn với mã dataset |
| Khôi phục bản sao lưu | **Kho dữ liệu → Khôi phục bản sao lưu** | Chọn đúng bộ dữ liệu trước khi nhập |

Web lưu riêng bộ lọc lớp, chủ đề và loại liên kết, bố cục, hiện thẻ chữ, hạt chảy, lưới, Local Graph, độ xòe, phạm vi nhánh và tiến độ học cho mỗi dataset. Các dữ liệu nhập nằm trong trình duyệt. Dùng **Xuất dữ liệu đồ thị** để mang theo kiến thức và tiến độ sang trình duyệt khác. Tiến độ từ tệp HTML cũ có thể chuyển bằng cách xuất JSON ở bản cũ rồi nhập vào web. Khi trùng mã dataset, web tạo bản nhập riêng.

Bộ lọc theo lớp, chủ đề, loại liên kết và Local Graph có trạng thái riêng cho từng bố cục. Khi đổi địa chỉ web hoặc đổi thiết bị, có thể dùng bản sao lưu để mang theo thiết đặt và tiến độ cho bộ dữ liệu tương ứng.

## Sửa nội dung

Mỗi bộ có một tệp trong `data/`. Để thêm một bộ có sẵn cho mọi lần chạy, chép JSON vào `data/` và thêm một mục `{ "id": "ma-bo", "title": "Tên bộ", "file": "ma-bo.json" }` trong `data/catalog.json`. Dùng cùng `id` trong tệp và danh mục.

- `nodes` có tối thiểu `id`, `name`, `layer`. Mỗi bộ có đúng một nút tâm L0. Các lớp hợp lệ từ 0 đến 6. `id` duy nhất trong bộ và dùng chữ, số, dấu gạch, gạch dưới, chấm hoặc hai chấm.
- `links` dùng `source`, `target`, `type`, `label`. `prereqs` là danh sách mã các nút cần học trước. Cả liên kết và tiên quyết phải trỏ tới các mã đã có. Tiên quyết cần tạo lộ trình có thứ tự học.
- `meta.basicRoute` có thể khai báo danh sách mã nút theo thứ tự bài nhập môn để bật nút **Lộ trình cơ bản**.
- `meta.branchLayout` chọn `snowflake` hoặc `tree`. Với `tree`, mỗi nút ngoài tâm cần `branch` và `parentId`. Nút cha nằm ở lớp thấp hơn. Ngoài tâm, nút cha và nút con cùng một nhánh.
- Có thể thêm `essence`, `definition`, `formula`, `example`, `misconception`, `explain`, `quiz`, `tags` và `en`. `data/schema.json` mô tả cấu trúc; trình nhập kiểm tra thêm mã trùng, liên kết, nút cha và vòng lặp tiên quyết.

## Cấu trúc bảo trì

| Tệp | Vai trò |
|---|---|
| `index.html`, `assets/` | Khung giao diện và giao diện hiển thị |
| `data/` | Danh mục, dữ liệu, tệp mẫu và lược đồ JSON |
| `app/data.js`, `app/storage.js`, `app/formats.js` | Chuẩn hóa nội dung, lưu phiên và xuất tệp |
| `app/main.js`, `app/mindmap.js` | Kho dữ liệu, nạp ứng dụng và nối các điều khiển |
| `app/graph.js`, `app/branch-*.js`, `app/hover.js` | Dựng đồ thị 3D, Rễ cây, Bông tuyết và bản tóm tắt khi rê |
| `app/topic-map.js`, `app/study.js` | Mindmap 2D, lộ trình, Feynman và Flashcard |
| `vendor/`, `serve.mjs`, `start.cmd` | Thư viện đi kèm, máy chủ cục bộ và khởi động Windows |

Chạy `npm test` để kiểm tra bộ dữ liệu và thiết đặt. Có thể phục vụ các tệp bằng máy chủ tĩnh của mình. Để dùng cùng dữ liệu đã nhập và tiến độ, tiếp tục mở web trên cùng trình duyệt và cùng địa chỉ cổng.
