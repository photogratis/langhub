/* =========================================================
 * korean_reading/ui/js/i18n.js
 * 모듈 내 한국어(ko) / 인도네시아어(id) 다국어 사전 및 UI 텍스트 적용
 * ========================================================= */

const KR_I18N = {
  ko: {
    tab_test: "📖 읽기 테스트",
    tab_public: "🎧 공개 녹음 듣기",
    tab_my: "🗂️ 내 녹음 관리",
    tab_staff_attempts: "🎙️ 전체 녹음 관리",
    tab_admin: "⚙️ 지문·그룹 관리",
    all_groups: "전체 그룹 (모든 읽기 자료)",
    ungrouped: "📌 단독 지문만 보기 (그룹 없음)",
    btn_copy_group_link: "🔗 그룹 링크 복사",
    btn_copy_link: "🔗 링크 복사",
    btn_share_passage: "🔗 공유 링크 복사",
    all_levels: "전체 난이도",
    level_beginner: "초급",
    level_intermediate: "중급",
    level_advanced: "고급",
    ph_tag: "태그 검색...",
    ph_search_title: "지문 제목 검색...",
    btn_reset_group: "✕ 전체 보기",
    page_unit_5: "5개씩",
    page_unit_10: "10개씩",
    page_unit_20: "20개씩",
    page_unit_50: "50개씩",
    summary_fmt: (total, p, tp) => `전체 <b>${total}</b>개 지문 (${p} / ${tp} 페이지)`,
    empty_passages: "조건에 맞는 읽기 지문이 없습니다.",
    btn_read_this: "이 지문 읽기",
    order_badge_fmt: n => `${n}번`,
    meta_fmt: (c, w, a) => `분량: <b>${c}음절 (${w}어절)</b> · 출제자: ${a}`,
    active_meta_fmt: (c, w, a) => `총 <b>${c}음절</b> · <b>${w}어절</b> · 작성자: ${a}`,
    tts_label: "🔊 지문 미리 듣기 (TTS)",
    tts_play: "▶️ 듣기",
    tts_stop: "⏹️ 정지",
    tts_opt_06: "0.6x (매우 천천히)",
    tts_opt_08: "0.8x (천천히)",
    tts_opt_10: "1.0x (보통)",
    tts_opt_12: "1.2x (빠르게)",
    lbl_vad_state: "측정 상태",
    vad_ready: "대기 중 — 아래 [녹음 시작]을 누른 뒤 읽기 시작하세요",
    vad_listening: "🎤 준비 완료! 첫 단어를 소리 내어 읽으면 카운트가 자동 시작됩니다...",
    vad_speaking: "🔴 발화 감지됨 — 속도 및 정확도 측정 중!",
    vad_cancelled: "녹음이 취소되었습니다.",
    vad_analyzing: "⏳ 녹음 파일 저장 및 발음 정확도 분석 중...",
    vad_done: "✅ 측정 완료!",
    vad_fail: "제출 실패",
    lbl_speech_time: "실제 발화 시간",
    sec_unit: "초",
    recognized_prefix: "인식된 발화",
    lbl_public_check: "내 기록을 공개하여 다른 학습자도 듣고 참고할 수 있게 하기",
    btn_start: "🎙️ 녹음 시작",
    btn_stop: "⏹️ 읽기 완료 · 채점하기",
    btn_cancel: "취소",
    btn_prev_in_group: "⬅️ 이전 지문",
    btn_next_in_group: "다음 지문 ➡️",
    report_title: "📊 읽기 평가 리포트",
    badge_public: "공개 기록 등록됨",
    badge_private: "비공개 기록",
    guest_claim_html:
      "⏳ 비회원 녹음은 <b>1시간 후 자동 삭제</b>됩니다. 지금 회원가입 또는 로그인하시면 방금 녹음한 데이터가 <b>내 계정에 영구 저장</b>됩니다!",
    btn_guest_signup: "🔐 회원가입 / 로그인하고 저장하기",
    stat_acc: "발음·내용 정확도",
    stat_speed: "읽기 속도 (분당 음절)",
    stat_time: "순수 발화 시간",
    diff_guide: "어절별 정확도 분석 (초록: 정확 / 빨강: 누락·오독 의심)",
    recognized_text_lbl: "인식된 텍스트",
    btn_retry: "🔄 다시 도전하기",
    passage_attempts_title: "🎧 이 지문을 읽은 사람들의 기록",
    empty_passage_attempts: "아직 이 지문에 등록된 읽기 기록이 없습니다. 첫 번째로 도전해 보세요!",
    lbl_pub_passage: "지문 선택",
    lbl_pub_sort: "정렬 기준",
    opt_all_public: "🌐 전체 지문 공개 기록 모두 보기",
    sort_recent: "최신 등록순",
    sort_accuracy: "정확도 높은순",
    sort_speed: "읽기 속도순 (CPM)",
    empty_public: "아직 공개된 읽기 기록이 없습니다. 첫 번째 공개 기록의 주인공이 되어 보세요!",
    acc_lbl: "정확도",
    speed_lbl: "속도",
    my_login_req: "로그인하시면 내 읽기 측정 기록과 공개 설정·삭제 관리가 가능합니다.",
    empty_my: "아직 응시한 읽기 기록이 없습니다.",
    btn_make_private: "🌐 공개 중 (비공개 전환)",
    btn_make_public: "🔒 비공개 (공개하기)",
    btn_delete: "🗑️ 삭제",
    btn_edit: "✏️ 수정",
    lbl_staff_passage: "지문 필터",
    lbl_staff_vis: "공개 상태",
    opt_staff_all_passages: "🌐 전체 지문 보기",
    opt_staff_vis_all: "전체 (공개+비공개)",
    opt_staff_vis_pub: "🌐 공개 녹음만",
    opt_staff_vis_priv: "🔒 비공개 녹음만",
    ph_staff_search: "학습자 닉네임 검색...",
    btn_search: "검색",
    badge_vis_pub: "🌐 공개",
    badge_vis_priv: "🔒 비공개",
    empty_staff_attempts: "조건에 맞는 녹음 기록이 없습니다.",
    staff_summary_fmt: total => `총 <b>${total}</b>건의 녹음 기록`,
    grp_sec_title: "📁 지문 그룹 관리",
    btn_toggle_grp: "+ 그룹 추가 / 목록 보기",
    lbl_grp_name: "그룹 제목 (한국어)",
    lbl_grp_name_id: "그룹 제목 (인도네시아어, 선택)",
    lbl_grp_desc: "그룹 설명 (선택)",
    btn_grp_save: "그룹 저장",
    edit_box_title: "✏️ 읽기 지문 수정",
    btn_close: "닫기",
    new_box_title: "새 읽기 지문 등록",
    lbl_group: "소속 그룹",
    lbl_order: "그룹 내 순서",
    opt_no_group: "그룹 없음 (단독 지문)",
    lbl_title: "제목",
    lbl_level: "난이도",
    lbl_tags: "태그 (쉼표 구분)",
    lbl_content: "읽기 본문",
    btn_save_edit: "수정 내용 저장",
    btn_create_passage: "지문 등록하기",
    all_groups_admin: "전체 그룹 지문 보기",
    ph_admin_search: "등록된 지문 제목 검색...",
  },
  id: {
    tab_test: "📖 Tes Membaca",
    tab_public: "🎧 Rekaman Publik",
    tab_my: "🗂️ Rekaman Saya",
    tab_staff_attempts: "🎙️ Semua Rekaman",
    tab_admin: "⚙️ Kelola Materi & Grup",
    all_groups: "Semua Grup (Semua Materi)",
    ungrouped: "📌 Materi Tunggal Saja (Tanpa Grup)",
    btn_copy_group_link: "🔗 Salin Link Grup",
    btn_copy_link: "🔗 Salin Link",
    btn_share_passage: "🔗 Salin Link Berbagi",
    all_levels: "Semua Tingkat",
    level_beginner: "Pemula",
    level_intermediate: "Menengah",
    level_advanced: "Mahir",
    ph_tag: "Cari tag...",
    ph_search_title: "Cari judul bacaan...",
    btn_reset_group: "✕ Lihat Semua",
    page_unit_5: "5 / hal",
    page_unit_10: "10 / hal",
    page_unit_20: "20 / hal",
    page_unit_50: "50 / hal",
    summary_fmt: (total, p, tp) => `Total <b>${total}</b> materi (Hal. ${p} / ${tp})`,
    empty_passages: "Tidak ada materi bacaan yang sesuai.",
    btn_read_this: "Baca Materi Ini",
    order_badge_fmt: n => `No. ${n}`,
    meta_fmt: (c, w, a) => `Panjang: <b>${c} suku kata (${w} kata)</b> · Penulis: ${a}`,
    active_meta_fmt: (c, w, a) => `Total <b>${c} suku kata</b> · <b>${w} kata</b> · Penulis: ${a}`,
    tts_label: "🔊 Dengarkan Contoh (TTS)",
    tts_play: "▶️ Putar",
    tts_stop: "⏹️ Berhenti",
    tts_opt_06: "0.6x (Sangat Lambat)",
    tts_opt_08: "0.8x (Lambat)",
    tts_opt_10: "1.0x (Normal)",
    tts_opt_12: "1.2x (Cepat)",
    lbl_vad_state: "Status Pengukuran",
    vad_ready: "Siap — Tekan [Mulai Rekam] di bawah lalu mulai membaca",
    vad_listening: "🎤 Siap! Waktu akan mulai otomatis saat Anda mengucapkan kata pertama...",
    vad_speaking: "🔴 Suara terdeteksi — Mengukur kecepatan & akurasi!",
    vad_cancelled: "Rekaman dibatalkan.",
    vad_analyzing: "⏳ Menyimpan rekaman & menganalisis akurasi pelafalan...",
    vad_done: "✅ Pengukuran Selesai!",
    vad_fail: "Gagal mengirim",
    lbl_speech_time: "Durasi Bicara Murni",
    sec_unit: " dtk",
    recognized_prefix: "Teks terdeteksi",
    lbl_public_check: "Publikasikan rekaman saya agar pelajar lain dapat mendengarkannya",
    btn_start: "🎙️ Mulai Rekam",
    btn_stop: "⏹️ Selesai · Nilai Sekarang",
    btn_cancel: "Batal",
    btn_prev_in_group: "⬅️ Materi Sebelumnya",
    btn_next_in_group: "Materi Berikutnya ➡️",
    report_title: "📊 Laporan Evaluasi Membaca",
    badge_public: "Dipublikasikan",
    badge_private: "Pribadi",
    guest_claim_html:
      "⏳ Rekaman tamu akan <b>otomatis dihapus setelah 1 jam</b>. Daftar atau masuk sekarang agar rekaman ini <b>tersimpan permanen di akun Anda</b>!",
    btn_guest_signup: "🔐 Daftar / Masuk untuk Menyimpan",
    stat_acc: "Akurasi Pelafalan",
    stat_speed: "Kecepatan Baca (CPM)",
    stat_time: "Waktu Bicara Murni",
    diff_guide: "Analisis per Kata (Hijau: Tepat / Merah: Terlewat/Kurang Tepat)",
    recognized_text_lbl: "Teks yang Dikenali",
    btn_retry: "🔄 Coba Lagi",
    passage_attempts_title: "🎧 Rekaman Pembaca Materi Ini",
    empty_passage_attempts: "Belum ada rekaman untuk materi ini. Jadilah yang pertama mencoba!",
    lbl_pub_passage: "Pilih Materi",
    lbl_pub_sort: "Urutkan",
    opt_all_public: "🌐 Semua Rekaman Publik",
    sort_recent: "Terbaru",
    sort_accuracy: "Akurasi Tertinggi",
    sort_speed: "Kecepatan Baca (CPM)",
    empty_public: "Belum ada rekaman publik. Jadilah yang pertama membagikan rekaman Anda!",
    acc_lbl: "Akurasi",
    speed_lbl: "Kecepatan",
    my_login_req: "Silakan masuk untuk melihat dan mengelola riwayat rekaman membaca Anda.",
    empty_my: "Anda belum memiliki riwayat tes membaca.",
    btn_make_private: "🌐 Publik (Ubah ke Pribadi)",
    btn_make_public: "🔒 Pribadi (Publikasikan)",
    btn_delete: "🗑️ Hapus",
    btn_edit: "✏️ Edit",
    lbl_staff_passage: "Filter Materi",
    lbl_staff_vis: "Status Publikasi",
    opt_staff_all_passages: "🌐 Semua Materi",
    opt_staff_vis_all: "Semua (Publik + Pribadi)",
    opt_staff_vis_pub: "🌐 Hanya Publik",
    opt_staff_vis_priv: "🔒 Hanya Pribadi",
    ph_staff_search: "Cari nama panggilan pelajar...",
    btn_search: "Cari",
    badge_vis_pub: "🌐 Publik",
    badge_vis_priv: "🔒 Pribadi",
    empty_staff_attempts: "Tidak ada rekaman yang sesuai filter.",
    staff_summary_fmt: total => `Total <b>${total}</b> rekaman`,
    grp_sec_title: "📁 Kelola Grup Materi Bacaan",
    btn_toggle_grp: "+ Tambah Grup / Lihat Daftar",
    lbl_grp_name: "Nama Grup (Korea)",
    lbl_grp_name_id: "Nama Grup (Indonesia, Opsional)",
    lbl_grp_desc: "Deskripsi Grup (Opsional)",
    btn_grp_save: "Simpan Grup",
    edit_box_title: "✏️ Edit Materi Bacaan",
    btn_close: "Tutup",
    new_box_title: "Tambah Materi Bacaan Baru",
    lbl_group: "Grup Materi",
    lbl_order: "Urutan",
    opt_no_group: "Tanpa Grup (Materi Tunggal)",
    lbl_title: "Judul",
    lbl_level: "Tingkat",
    lbl_tags: "Tag (pisahkan dengan koma)",
    lbl_content: "Teks Bacaan",
    btn_save_edit: "Simpan Perubahan",
    btn_create_passage: "Simpan Materi",
    all_groups_admin: "Semua Grup Materi",
    ph_admin_search: "Cari judul materi terdaftar...",
  },
};

function getKrLang() {
  return typeof currentLang !== "undefined" && currentLang === "id" ? "id" : "ko";
}

function tKr(key) {
  const lang = getKrLang();
  return KR_I18N[lang]?.[key] ?? KR_I18N.ko[key] ?? key;
}

function formatKrLevel(level) {
  if (level === "초급") return tKr("level_beginner");
  if (level === "중급") return tKr("level_intermediate");
  if (level === "고급") return tKr("level_advanced");
  return level || "";
}

function getGroupDisplayName(groupObj) {
  if (!groupObj) return "";
  if (getKrLang() === "id" && groupObj.title_id) {
    return groupObj.title_id;
  }
  return groupObj.title || "";
}

function applyKreadingLanguage() {
  const setText = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.textContent = tKr(key);
  };
  const setPh = (id, key) => {
    const el = document.getElementById(id);
    if (el) el.placeholder = tKr(key);
  };

  setText("kr-tab-test", "tab_test");
  setText("kr-tab-public", "tab_public");
  setText("kr-tab-my", "tab_my");
  setText("kr-tab-staff-attempts", "tab_staff_attempts");
  setText("kr-tab-admin", "tab_admin");

  setText("kr-btn-copy-group-link", "btn_copy_group_link");
  setText("kr-btn-share-passage", "btn_share_passage");

  setPh("kr-filter-tag", "ph_tag");
  setPh("kr-filter-q", "ph_search_title");
  setText("kr-btn-reset-group", "btn_reset_group");

  const lvlSel = document.getElementById("kr-filter-level");
  if (lvlSel && lvlSel.options.length >= 4) {
    lvlSel.options[0].textContent = tKr("all_levels");
    lvlSel.options[1].textContent = tKr("level_beginner");
    lvlSel.options[2].textContent = tKr("level_intermediate");
    lvlSel.options[3].textContent = tKr("level_advanced");
  }

  const testPs = document.getElementById("kr-test-pagesize");
  if (testPs && testPs.options.length >= 4) {
    testPs.options[0].textContent = tKr("page_unit_5");
    testPs.options[1].textContent = tKr("page_unit_10");
    testPs.options[2].textContent = tKr("page_unit_20");
    testPs.options[3].textContent = tKr("page_unit_50");
  }

  setText("kr-btn-prev-passage", "btn_prev_in_group");
  setText("kr-btn-next-passage", "btn_next_in_group");
  setText("kr-btn-close-panel", "btn_close");
  setText("kr-lbl-tts", "tts_label");
  setText("kr-btn-tts-play", "tts_play");
  setText("kr-btn-tts-stop", "tts_stop");

  const ttsRateSel = document.getElementById("kr-tts-rate");
  if (ttsRateSel && ttsRateSel.options.length >= 7) {
    ttsRateSel.options[1].textContent = tKr("tts_opt_06");
    ttsRateSel.options[3].textContent = tKr("tts_opt_08");
    ttsRateSel.options[5].textContent = tKr("tts_opt_10");
    ttsRateSel.options[6].textContent = tKr("tts_opt_12");
  }

  setText("kr-lbl-vad-state", "lbl_vad_state");
  setText("kr-vad-status", "vad_ready");
  setText("kr-lbl-speech-time", "lbl_speech_time");
  setText("kr-lbl-public-check", "lbl_public_check");
  setText("kr-btn-start", "btn_start");
  setText("kr-btn-stop", "btn_stop");
  setText("kr-btn-cancel", "btn_cancel");

  setText("kr-report-title", "report_title");
  const guestClaimTextEl = document.getElementById("kr-guest-claim-text");
  if (guestClaimTextEl) guestClaimTextEl.innerHTML = tKr("guest_claim_html");
  setText("kr-btn-guest-signup", "btn_guest_signup");

  setText("kr-stat-acc", "stat_acc");
  setText("kr-stat-speed", "stat_speed");
  setText("kr-stat-time", "stat_time");
  setText("kr-diff-guide", "diff_guide");
  setText("kr-recognized-text-lbl", "recognized_text_lbl");
  setText("kr-btn-retry", "btn_retry");

  setText("kr-passage-attempts-title", "passage_attempts_title");
  const detailSort = document.getElementById("kr-detail-attempts-sort");
  if (detailSort && detailSort.options.length >= 3) {
    detailSort.options[0].textContent = tKr("sort_recent");
    detailSort.options[1].textContent = tKr("sort_accuracy");
    detailSort.options[2].textContent = tKr("sort_speed");
  }

  setText("kr-lbl-pub-passage", "lbl_pub_passage");
  setText("kr-lbl-pub-sort", "lbl_pub_sort");
  const pubSort = document.getElementById("kr-pub-sort");
  if (pubSort && pubSort.options.length >= 3) {
    pubSort.options[0].textContent = tKr("sort_recent");
    pubSort.options[1].textContent = tKr("sort_accuracy");
    pubSort.options[2].textContent = tKr("sort_speed");
  }

  setText("kr-lbl-staff-passage", "lbl_staff_passage");
  setText("kr-lbl-staff-vis", "lbl_staff_vis");
  setPh("kr-staff-filter-q", "ph_staff_search");
  setText("kr-btn-staff-search", "btn_search");
  const staffVis = document.getElementById("kr-staff-filter-visibility");
  if (staffVis && staffVis.options.length >= 3) {
    staffVis.options[0].textContent = tKr("opt_staff_vis_all");
    staffVis.options[1].textContent = tKr("opt_staff_vis_pub");
    staffVis.options[2].textContent = tKr("opt_staff_vis_priv");
  }

  setText("kr-grp-sec-title", "grp_sec_title");
  setText("kr-btn-toggle-grp", "btn_toggle_grp");
  setText("kr-lbl-grp-name", "lbl_grp_name");
  setText("kr-lbl-grp-name-id", "lbl_grp_name_id");
  setText("kr-lbl-grp-level", "lbl_level");
  setText("kr-lbl-grp-desc", "lbl_grp_desc");
  setText("kr-lbl-grp-tags", "lbl_tags");
  setText("kr-btn-grp-submit", "btn_grp_save");
  setText("kr-btn-grp-cancel", "btn_cancel");

  setText("kr-edit-box-title", "edit_box_title");
  setText("kr-btn-edit-close", "btn_close");
  setText("kr-lbl-edit-group", "lbl_group");
  setText("kr-lbl-edit-order", "lbl_order");
  setText("kr-lbl-edit-title", "lbl_title");
  setText("kr-lbl-edit-level", "lbl_level");
  setText("kr-lbl-edit-tags", "lbl_tags");
  setText("kr-lbl-edit-content", "lbl_content");
  setText("kr-btn-edit-save", "btn_save_edit");
  setText("kr-btn-edit-cancel", "btn_cancel");

  setText("kr-new-box-title", "new_box_title");
  setText("kr-lbl-new-group", "lbl_group");
  setText("kr-lbl-new-order", "lbl_order");
  setText("kr-lbl-new-title", "lbl_title");
  setText("kr-lbl-new-level", "lbl_level");
  setText("kr-lbl-new-tags", "lbl_tags");
  setText("kr-lbl-new-content", "lbl_content");
  setText("kr-btn-new-submit", "btn_create_passage");
  setPh("kr-admin-filter-q", "ph_admin_search");

  if (typeof renderGroupDropdowns === "function") renderGroupDropdowns();
  if (typeof renderAdminGroupList === "function") renderAdminGroupList();
}