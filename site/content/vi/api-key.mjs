// Every statement about Remote Control and Claude in Chrome links to the page
// of Claude Code's docs it comes from. Read them again before changing one,
// then change `updated` and the dates in the text.
const DOCS = "https://code.claude.com/docs/en";
const ISSUES = "https://github.com/nk-batman21/afar/issues";

export default {
  path: "/vi/claude-code-tu-xa-voi-api-key/",
  updated: "2026-12-14",
  title: "Điều khiển Claude Code từ xa khi dùng API key | Afar",
  description: "Claude Code chạy bằng API key hay ANTHROPIC_BASE_URL riêng vẫn theo dõi được từ điện thoại. Cái gì cần tài khoản claude.ai, cái gì không, đã thử những gì.",
  sections: [
    {
      type: "hero",
      title: "Điều khiển Claude Code từ xa khi dùng API key",
      lead: "Afar chạy bên trong Claude Code và không đụng đến cách đăng nhập, nên dùng API key hay base URL riêng cũng được.",
      visual: { kind: "shell", command: "export ANTHROPIC_API_KEY=...\nclaude\n/afar", phone: "approve" },
    },
    {
      type: "prose",
      title: "Cái gì cần đăng nhập claude.ai",
      body: "Claude Code có sẵn tính năng điều khiển từ xa và kết nối Chrome. Cả hai đi qua tài khoản claude.ai, nên một số cách cài đặt không dùng được.",
      list: [
        `**Remote Control** cần gói Pro, Max, Ultra, Team hoặc Enterprise, không hỗ trợ API key. Tính năng này cũng không dùng được trên Amazon Bedrock, Agent Platform của Google Cloud, Microsoft Foundry, hoặc khi \`ANTHROPIC_BASE_URL\` trỏ tới máy chủ khác, chẳng hạn một LLM gateway ([yêu cầu](${DOCS}/remote-control#requirements)).`,
        `**Claude in Chrome** cần gói Claude trả phí và đăng nhập bằng \`/login\`. Dùng API key thì nó luôn tắt, và nó không chạy qua các nhà cung cấp đám mây nói trên ([điều kiện](${DOCS}/chrome#prerequisites)).`,
      ],
      after: "Nếu bạn có gói Claude thì có khi dùng luôn hai tính năng đó là đủ. Trang so sánh với [Remote Control](page:remote-control) và [Claude in Chrome](page:chrome) nói rõ khi nào nên dùng cái nào.",
    },
    {
      type: "facts",
      title: "Còn Afar cần gì",
      items: [
        { title: "Claude Code, đăng nhập kiểu nào cũng được", body: `Afar là plugin chạy bên trong Claude Code, và loại plugin này [chạy được với mọi nhà cung cấp model](${DOCS}/plugins/mods/overview#where-mods-run). Prompt gửi từ điện thoại chạy như thể bạn gõ trên máy tính.` },
        { title: "Một relay để điện thoại kết nối", body: "Chạy trên máy tính của bạn qua Tailscale Funnel, trên tài khoản Cloudflare của bạn, hoặc trên máy chủ riêng. Relay chỉ chuyển tin nhắn đã mã hóa và không đọc được." },
        { title: "Không cần gì từ key của bạn", body: "Afar không bao giờ đọc, gửi hay chuyển tiếp API key, và không tự gọi model." },
      ],
    },
    {
      type: "prose",
      title: "Đã thử những gì",
      list: [
        "**API key hoặc base URL riêng:** thử ngày 14/12/2026 với Claude Code 2.1.346 trên Linux, bằng `ANTHROPIC_API_KEY` và bằng `ANTHROPIC_AUTH_TOKEN`. `ANTHROPIC_BASE_URL` trỏ tới một máy chủ thử nghiệm, không phải nhà cung cấp thật. Ghép máy, xem phiên, gửi prompt, duyệt và từ chối lệnh đều chạy được từ trình duyệt cỡ điện thoại.",
        `**Amazon Bedrock, Agent Platform của Google Cloud và Microsoft Foundry:** chưa thử. Afar không nói chuyện với nhà cung cấp model, nên nhiều khả năng cũng chạy như vậy. Nếu không chạy, hãy [báo lỗi cho chúng tôi](${ISSUES}).`,
        "**Chrome:** kết nối Chrome của Afar cũng không có tài khoản. Cần Claude Code 2.1.328 trở lên và tiện ích Afar Browser Link ([cách hoạt động](page:chrome)).",
      ],
    },
    {
      type: "install",
      lead: "Chạy trong shell nào dùng được lệnh `claude`, với đúng các biến môi trường bạn đang dùng. Cần Claude Code 2.1.287 trở lên.",
    },
    {
      type: "feature",
      title: "Rồi dùng từ điện thoại",
      body: [
        "Xem trực tiếp mọi phiên, duyệt hoặc từ chối lệnh với đúng các lựa chọn của Claude Code, trả lời câu hỏi, gửi prompt tiếp theo và dừng Claude khi cần.",
        "Đầy đủ những gì điện thoại làm được ở trang [Điều khiển Claude Code từ điện thoại](page:phone).",
      ],
      pictures: ["home", "thread"],
    },
    {
      type: "faq",
      items: [
        { docs: "Afar có yêu cầu gói Claude cụ thể không? Dùng API key có được không?" },
        { docs: "Có cách nào thay Remote Control của Claude Code không?" },
        { q: "Gateway của tôi có thấy gì từ Afar không?", a: "Chỉ thấy những yêu cầu Claude Code tự gửi. Dữ liệu giữa điện thoại và máy tính đi qua relay bạn chọn, mã hóa đầu cuối, không đi qua nhà cung cấp model." },
        { docs: "Dùng Afar có cần VPN, mở cổng hay thuê máy chủ riêng không?" },
        { docs: "Có cách nào thay Claude in Chrome mà không phải đăng nhập thêm không?" },
      ],
    },
    { type: "guides" },
  ],
};
