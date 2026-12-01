# Changelog — Rix Hold'em Pro

## [4.0.0] - 2026-12-01 (Meta 2026 GTO, Monte Carlo & SNG Rebuild)
### Sửa lỗi nghiêm trọng (P0)
- **Sửa lỗi đánh giá Sảnh Wheel (`A-2-3-4-5`)**: Sảnh 5 nay chấm theo `straightHigh = 5` thay vì `14`, đảm bảo thua đúng luật trước `6-5-4-3-2` và `K-Q-J-10-9`.
- **Sửa kẹt Pre-Action**: Tách `consumePreAction()` khỏi `isLoopRunning` giúp `Check/Fold`, `Tự động Check` và `Call Mọi Cược` phản hồi tức thì.
- **Sửa luật Min-Raise & phím `R`**: Chặn phím `R` khi không đủ quyền tố; All-in thiếu không mở lại cược trái luật; kéo thanh trượt lên tối đa luôn đạt chính xác mức `ALL-IN`.
- **Sửa Side-Pot, Mucked Cards & Lưu trữ**: Hiện trực tiếp các Side Pot trên bàn; ẩn bài của bot đã Fold khi kết thúc; tính thắng/thua theo lợi nhuận ròng; cập nhật `biggestPot` và `bestHandName` để mở khóa toàn bộ thành tựu; lưu vốn `heroChips` và toàn bộ cài đặt vào `localStorage`.
- **Sửa CSS & Hiệu ứng 3D**: Sửa lỗi cú pháp `'RIX HOLD\'EM PRO'`, định nghĩa `--rix`, bỏ `overflow: hidden` cắt mất bong bóng thoại ghế trên, và diff DOM lá bài giúp hiệu ứng lật bài 3D chạy mượt 60fps.

### Nâng cấp chuẩn 2026
- **Monte Carlo Win Equity & Outs Radar chuẩn xác (`equity-engine.js`)**: Mô phỏng hàng trăm kịch bản theo thời gian thực + hiển thị **Broadcast All-in Equity %** trên bàn khi tất cả All-in; Outs Radar tự tắt ở River và phân biệt chuẩn Flush / OESD / Gutshot / Wheel / Combo 15 outs.
- **Bot AI chuẩn Pot Odds & Semi-Bluff (`bot-brain.js`)**: Định giá bài Pre-flop theo đôi/đồng chất/liên tiếp/vị trí, biết tính Pot Odds và bỏ bài rác khi đối mặt All-in lớn (sửa lỗi bot Leo không bao giờ Fold).
- **Chế độ Sit & Go Tournament**: Tăng Blind sau mỗi 6 ván, loại người chơi hết chip, áp dụng luật Heads-Up (Dealer = SB).
- **Bảng Thứ hạng bài Poker (`?`), Lịch sử 20 ván đấu, Native `<dialog>`, và PWA (`manifest.webmanifest` + `sw.js`)**.
