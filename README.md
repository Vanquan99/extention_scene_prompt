# Labs Scene Image Flow

Chrome unpacked extension để chia description thành timeline, viết prompt theo từng cảnh và tự động gửi prompt sang Google Labs/Flow/ImageFX.

## Cài vào Chrome Developer mode

1. Mở `chrome://extensions`.
2. Bật `Developer mode`.
3. Chọn `Load unpacked`.
4. Chọn thư mục này: `/Users/ominext_1/Development/Projects/extention_flow`.

## Cách dùng

1. Bấm icon extension.
2. Nhập `Description`.
3. Chọn `AI tự chọn số cảnh` hoặc `Tự nhập số cảnh`.
4. Nếu dùng AI, chọn `Auto free fallback`, nhập Gemini API key và tùy chọn OpenAI API key. API key chỉ lưu trong `chrome.storage.local` của Chrome trên máy này.
5. Chọn tỉ lệ ảnh, prompt chung cho style ảnh và mô tả nhân vật/đối tượng cố định nếu có.
6. Bấm `Tạo timeline & prompt`.
7. Bấm `Mở Google Labs`, đăng nhập và mở đúng công cụ tạo ảnh nếu Labs yêu cầu.
8. Quay lại popup, bấm `Gửi prompt sang Labs`.

Extension sẽ tự tìm ô prompt, điền từng cảnh, bấm nút generate/create và chờ ảnh mới xuất hiện. Nếu lấy được URL ảnh, extension sẽ tải về thư mục Downloads `labs-scene-flow/`.

## Lưu ý kỹ thuật

Google Labs không cung cấp API public ổn định cho luồng tạo ảnh trong trang web. Vì vậy phần tự động tạo ảnh dùng content script để thao tác UI theo selector phổ biến. Nếu Google đổi DOM, yêu cầu CAPTCHA, waitlist, hoặc chặn automation, extension sẽ dừng và hiển thị lý do trong panel nổi trên trang.

Khi chọn chế độ thủ công, timeline/prompt được tạo local trong extension. Khi chọn chế độ AI, description được gửi trực tiếp từ extension đến provider đã chọn:

- OpenAI: `https://api.openai.com/v1/responses`
- Gemini: `https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`

Extension mặc định ưu tiên Gemini free-tier models theo thứ tự fallback: `gemini-3.1-flash-lite`, `gemini-3.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash-lite`. Nếu model/provider trả lỗi quota hoặc rate limit, extension tự thử model tiếp theo. OpenAI API chỉ được dùng làm fallback khi bạn nhập OpenAI API key; OpenAI API không có model miễn phí cố định, phụ thuộc credits/tier của tài khoản.

Mỗi ô `Prompt tạo ảnh` dưới từng cảnh chính là nội dung sẽ gửi sang Google Labs. Prompt cuối là một câu mô tả ảnh liền mạch, không còn nhãn như `Tone:` hoặc `Visual style:`. Nó chỉ gồm visual action của cảnh đó, setting, props, atmosphere, motifs ngắn, identity ngắn, palette, style chung, composition, aspect ratio và negative constraints. Full script chỉ dùng ở bước AI chia timeline, không nhét lại vào từng image prompt.

Extension không dùng server trung gian.
