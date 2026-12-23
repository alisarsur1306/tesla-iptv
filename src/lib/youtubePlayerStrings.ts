import type { ErrorKind } from './youtubePlayer.ts';
import type { Locale } from './locale';

const en = {
  close: 'Back to videos', check: 'Check', checkTitle: 'YouTube check', checkPhoto: 'Take one photo of this screen.',
  runCheck: 'YouTube not playing? Run the check',
  tapToPlay: 'Tap to play', tapHint: 'The browser is waiting for your tap. You can also tap the play button inside the video.',
  startMuted: 'Start without sound', startMutedHint: 'It did not start with sound. Tap the play button inside the video, or start it without sound.',
  soundOn: 'Turn sound on', soundOffHint: 'Playing without sound.',
  stuck: 'The video is not moving. If an ad is running, just wait. Check that the car is in Park and has internet.',
  noAnswer: 'YouTube\'s player did not load. Check the car\'s internet connection.',
  retry: 'Try again', ended: 'The video ended', playAgain: 'Play again',
  openOnYouTube: 'Open on YouTube', leaves: 'This leaves the app.', opensNewTab: 'opens in a new tab',
  error: 'error',
  errors: {
    badLink: 'This video link is not valid.',
    html5: 'This browser could not play this video.',
    removed: 'This video was removed or is private.',
    notAllowed: 'YouTube will not play this video here. Its owner may block other sites, it may be gone, or YouTube wants a sign-in. Try another video.',
    identity: 'YouTube could not tell which site is asking to play this video.',
    unknown: 'YouTube reported a problem with this video.',
  } satisfies Record<ErrorKind, string> as Record<ErrorKind, string>,
};

export const youtubePlayerStrings: Record<Locale, typeof en> = {
  en,
  he: {
    close: 'חזרה לסרטונים', check: 'בדיקה', checkTitle: 'בדיקת YouTube', checkPhoto: 'צלם תמונה אחת של המסך הזה.',
    runCheck: 'YouTube לא מנגן? הפעל בדיקה',
    tapToPlay: 'הקש לניגון', tapHint: 'הדפדפן מחכה להקשה שלך. אפשר גם להקיש על כפתור הניגון בתוך הסרטון.',
    startMuted: 'התחל בלי קול', startMutedHint: 'הסרטון לא התחיל עם קול. הקש על כפתור הניגון בתוך הסרטון, או התחל בלי קול.',
    soundOn: 'הפעל קול', soundOffHint: 'מנגן בלי קול.',
    stuck: 'הסרטון לא זז. אם רצה פרסומת, פשוט חכה. בדוק שהרכב בחניה (P) ושיש אינטרנט.',
    noAnswer: 'הנגן של YouTube לא נטען. בדוק את חיבור האינטרנט של הרכב.',
    retry: 'נסה שוב', ended: 'הסרטון הסתיים', playAgain: 'נגן שוב',
    openOnYouTube: 'פתיחה ב-YouTube', leaves: 'זה יוצא מהאפליקציה.', opensNewTab: 'נפתח בכרטיסייה חדשה',
    error: 'שגיאה',
    errors: {
      badLink: 'הקישור לסרטון אינו תקין.',
      html5: 'הדפדפן הזה לא הצליח לנגן את הסרטון.',
      removed: 'הסרטון הוסר או שהוא פרטי.',
      notAllowed: 'YouTube לא מנגן את הסרטון הזה כאן. ייתכן שהבעלים חוסם אתרים אחרים, שהסרטון הוסר, או ש-YouTube דורש התחברות. נסה סרטון אחר.',
      identity: 'YouTube לא זיהה איזה אתר מבקש לנגן את הסרטון.',
      unknown: 'YouTube דיווח על בעיה בסרטון הזה.',
    },
  },
  ar: {
    close: 'العودة إلى الفيديوهات', check: 'فحص', checkTitle: 'فحص يوتيوب', checkPhoto: 'التقط صورة واحدة لهذه الشاشة.',
    runCheck: 'يوتيوب لا يعمل؟ شغّل الفحص',
    tapToPlay: 'اضغط للتشغيل', tapHint: 'المتصفح ينتظر ضغطتك. يمكنك أيضًا الضغط على زر التشغيل داخل الفيديو.',
    startMuted: 'ابدأ بدون صوت', startMutedHint: 'لم يبدأ الفيديو مع الصوت. اضغط زر التشغيل داخل الفيديو، أو ابدأ بدون صوت.',
    soundOn: 'شغّل الصوت', soundOffHint: 'يعمل بدون صوت.',
    stuck: 'الفيديو لا يتحرك. إذا كان هناك إعلان فانتظر قليلًا. تأكد أن السيارة في وضع الوقوف (P) وأن الإنترنت يعمل.',
    noAnswer: 'لم يتم تحميل مشغّل يوتيوب. تحقق من اتصال السيارة بالإنترنت.',
    retry: 'حاول مجددًا', ended: 'انتهى الفيديو', playAgain: 'شغّل مرة أخرى',
    openOnYouTube: 'افتح في يوتيوب', leaves: 'هذا يخرجك من التطبيق.', opensNewTab: 'يُفتح في علامة تبويب جديدة',
    error: 'خطأ',
    errors: {
      badLink: 'رابط الفيديو غير صالح.',
      html5: 'لم يتمكن هذا المتصفح من تشغيل الفيديو.',
      removed: 'تمت إزالة هذا الفيديو أو أنه خاص.',
      notAllowed: 'يوتيوب لا يشغّل هذا الفيديو هنا. ربما يمنع صاحبه المواقع الأخرى، أو تمت إزالته، أو يطلب يوتيوب تسجيل الدخول. جرّب فيديو آخر.',
      identity: 'لم يتعرف يوتيوب على الموقع الذي يطلب تشغيل الفيديو.',
      unknown: 'أبلغ يوتيوب عن مشكلة في هذا الفيديو.',
    },
  },
};
