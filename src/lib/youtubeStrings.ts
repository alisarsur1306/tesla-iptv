const en = {
  rows: { trending: 'Trending', music: 'Music', gaming: 'Gaming', sports: 'Sports', news: 'News', kids: 'Kids', shorts: 'Shorts' },
  continueWatching: 'Continue watching', search: 'Search YouTube or paste a link', searchButton: 'Search',
  clear: 'Clear', region: 'Country', videos: 'Videos', channels: 'Channels', home: 'YouTube home',
  loading: 'Loading YouTube…', noResults: 'Nothing found. Try other words.', failed: 'Could not load YouTube. Try again.',
  retry: 'Try again', notConfigured: 'YouTube browsing is not set up on this server yet. Paste a YouTube link to watch it here.',
  dailyLimit: 'We\'ve used today\'s free YouTube allowance. Paste a link, or open YouTube with the button above. Browsing is back tomorrow.',
  partial: 'Some rows are resting until tomorrow (free daily allowance).',
  connectGoogle: 'Connect Google', connectSoon: 'Your subscriptions here — coming after Google approves it.',
  live: 'LIVE', channelVideos: 'Latest videos', badLink: 'That link is not a YouTube video.',
};

export const youtubeStrings: Record<'en' | 'he' | 'ar', typeof en> = {
  en,
  he: {
    rows: { trending: 'חם עכשיו', music: 'מוזיקה', gaming: 'גיימינג', sports: 'ספורט', news: 'חדשות', kids: 'ילדים', shorts: 'Shorts' },
    continueWatching: 'המשך צפייה', search: 'חיפוש ביוטיוב או הדבקת קישור', searchButton: 'חיפוש',
    clear: 'ניקוי', region: 'מדינה', videos: 'סרטונים', channels: 'ערוצים', home: 'דף הבית של YouTube',
    loading: 'טוען את YouTube…', noResults: 'לא נמצא דבר. נסה מילים אחרות.', failed: 'לא ניתן לטעון את YouTube. נסה שוב.',
    retry: 'נסה שוב', notConfigured: 'הגלישה ביוטיוב עדיין לא הוגדרה בשרת הזה. אפשר להדביק קישור של יוטיוב כדי לצפות כאן.',
    dailyLimit: 'המכסה החינמית של YouTube להיום נוצלה. אפשר להדביק קישור או לפתוח את YouTube בכפתור למעלה. הגלישה תחזור מחר.',
    partial: 'חלק מהשורות יחזרו מחר (מכסה יומית חינמית).',
    connectGoogle: 'התחברות ל-Google', connectSoon: 'המינויים שלך כאן — אחרי ש-Google יאשרו.',
    live: 'חי', channelVideos: 'סרטונים אחרונים', badLink: 'הקישור הזה אינו סרטון ביוטיוב.',
  },
  ar: {
    rows: { trending: 'الرائج', music: 'موسيقى', gaming: 'ألعاب', sports: 'رياضة', news: 'أخبار', kids: 'أطفال', shorts: 'Shorts' },
    continueWatching: 'متابعة المشاهدة', search: 'ابحث في يوتيوب أو الصق رابطًا', searchButton: 'بحث',
    clear: 'مسح', region: 'الدولة', videos: 'فيديوهات', channels: 'قنوات', home: 'صفحة YouTube الرئيسية',
    loading: 'جارٍ تحميل YouTube…', noResults: 'لم يتم العثور على شيء. جرّب كلمات أخرى.', failed: 'تعذر تحميل YouTube. حاول مجددًا.',
    retry: 'حاول مجددًا', notConfigured: 'لم يتم إعداد تصفح يوتيوب على هذا الخادم بعد. الصق رابط يوتيوب للمشاهدة هنا.',
    dailyLimit: 'استُخدم الحد المجاني اليومي من YouTube. الصق رابطًا أو افتح YouTube من الزر في الأعلى. يعود التصفح غدًا.',
    partial: 'بعض الصفوف تعود غدًا (الحد المجاني اليومي).',
    connectGoogle: 'ربط حساب Google', connectSoon: 'اشتراكاتك هنا — بعد موافقة Google.',
    live: 'مباشر', channelVideos: 'أحدث الفيديوهات', badLink: 'هذا الرابط ليس فيديو يوتيوب.',
  },
};
