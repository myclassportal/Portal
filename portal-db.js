const SUPABASE_URL = "https://ylzoftakuaocdtezbyga.supabase.co";
const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlsem9mdGFrdWFvY2R0ZXpieWdhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1NjczMjAsImV4cCI6MjA5NzE0MzMyMH0.hFoXNtWSepg6TbYKHitTbrOm3VimC6BKEy0xMMh19XM";

window.gradesList = window.gradesList || [];
window.subjectsList = window.subjectsList || [];
window.homeworksList = window.homeworksList || [];
window.studentHomeworksStatus = window.studentHomeworksStatus || [];
window.checklistsList = window.checklistsList || [];
window.checklistRecordsList = window.checklistRecordsList || [];
window.gameProgressList = window.gameProgressList || [];
window.studentHomeworkPhotosList = window.studentHomeworkPhotosList || [];
window.isUploadingActive = window.isUploadingActive || false;

function onSupabaseLoad() {
    initPortalSupabase();
}

function initPortalSupabase() {
    const hasSupabaseLib = (typeof supabase !== 'undefined' && supabase !== null) || (window.supabase !== undefined && window.supabase !== null);
    if (hasSupabaseLib) {
        try {
            const lib = window.supabase || supabase;
            supabaseClient = lib.createClient(SUPABASE_URL, SUPABASE_KEY);
            loadPortalData();
        } catch (e) {
            console.error(e);
            supabaseClient = null;
        }
    } else {
        supabaseClient = null;
    }
}

function isNetworkError(error) {
    if (!error) return false;
    const msg = (error.message || '').toLowerCase();
    return msg.includes('failed to fetch') || 
           msg.includes('network error') || 
           msg.includes('networkerror') || 
           msg.includes('load failed') || 
           msg.includes('timeout') ||
           error.status === 0 || 
           error.status === 502 || 
           error.status === 503 || 
           error.status === 504;
}

async function registerLastVisited(studentId, token, bypassCooldown) {
    if (!supabaseClient) return;
    const now = Date.now();
    const lastRegisterStr = localStorage.getItem('portal_last_visited_time');
    const lastRegister = lastRegisterStr ? parseInt(lastRegisterStr, 10) : 0;

    if (!bypassCooldown && (now - lastRegister < 60000)) {
        return;
    }

    try {
        const shamsiDate = getShamsiDateString(new Date());
        const nowTime = new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
        const visitedAtStr = `${shamsiDate} ساعت ${nowTime}`;

        await supabaseClient.rpc('update_last_visited', {
            query_student_id: studentId,
            query_token: token,
            visited_at: visitedAtStr
        });

        localStorage.setItem('portal_last_visited_time', String(now));
    } catch (err) {
        console.error(err);
    }
}

function linkify(text) {
    if (!text) return "";
    const urlRegex = /https?:\/\/[^\s<>"']*[^\s<>"'.,!?:;،؟]/g;
    return text.replace(urlRegex, function(url) {
        return '<a href="' + url + '" target="_blank" style="color: #0288d1; text-decoration: underline; word-break: break-all;">' + url + '</a>';
    });
}

async function loadPortalData() {
    let urlParams = new URLSearchParams(window.location.search);
    let studentId = urlParams.get('student_id');
    let token = urlParams.get('token');

    if (studentId && token) {
        localStorage.setItem('saved_student_id', studentId);
        localStorage.setItem('saved_token', token);
    } else {
        studentId = localStorage.getItem('saved_student_id');
        token = localStorage.getItem('saved_token');
        if (studentId && token) {
            const newUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + `?student_id=${studentId}&token=${token}`;
            window.history.replaceState({ path: newUrl }, '', newUrl);
            urlParams = new URLSearchParams(window.location.search);
        }
    }

    if (!studentId || !token) {
        showError("شناسه یا رمز ورودت (توکن) پیدا نشد.");
        return;
    }

    if (isUploadingActive) {
        return;
    }

    if (!navigator.onLine) {
        showError("آفلاین شدی! لطفاً اینترنتت رو چک کن.");
        return;
    }

    try {
        if (!supabaseClient) {
            initPortalSupabase();
        }
        if (!supabaseClient) return;

        const { data: school, error: errSchool } = await supabaseClient.from('school_info').select('*').limit(1).maybeSingle();
        if (errSchool && isNetworkError(errSchool)) {
            showError("ارتباط با سرور برقرار نشد. لطفاً اینترنتت رو چک کن.");
            return;
        }

        if (school && !errSchool) {
            document.getElementById('portal-school-name').textContent = school.school_name || 'نام مدرسه';
            document.getElementById('portal-grade-level').textContent = school.grade_level || 'کلاس';
            teacherPhone = school.teacher_phone || "";

            if (school.announcement && school.announcement_time) {
                const ageInHours = (Date.now() - school.announcement_time) / (1000 * 60 * 60);
                if (ageInHours < 20) {
                    document.getElementById('portal-daily-message').style.display = 'block';
                    document.getElementById('daily-message-text').innerHTML = linkify(school.announcement);
                    const dateObj = new Date(school.announcement_time);
                    const timeStr = dateObj.toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' });
                    const shamsiDate = getShamsiDateString(dateObj);
                    const uiShamsiDate = formatShamsiToUIDate(shamsiDate);
                    document.getElementById('daily-message-time').textContent = `فرستاده شده در تاریخ ${toPersianNum(uiShamsiDate)} ساعت ${toPersianNum(timeStr)}`;
                } else {
                    document.getElementById('portal-daily-message').style.display = 'none';
                }
            } else {
                document.getElementById('portal-daily-message').style.display = 'none';
            }
        }

        const { data: stdArr, error: errStd } = await supabaseClient.rpc('get_student_profile', { query_student_id: studentId, query_token: token });
        if (errStd) {
            if (isNetworkError(errStd)) {
                showError("ارتباط با سرور برقرار نشد. لطفاً اینترنتت رو چک کن.");
                return;
            }
            showError("خطای تایید هویت: اسمت توی سیستم پیدا نشد یا رمز ورودت اشتباهه.");
            return;
        }

        if (!stdArr || stdArr.length === 0) {
            showError("خطای تایید هویت: اسمت توی سیستم پیدا نشد یا رمز ورودت اشتباهه.");
            return;
        }
        studentData = stdArr[0];

        const { data: subs, error: errSubs } = await supabaseClient.from('subjects').select('*');
        subjectsList = subs || [];

        const { data: grades, error: errGrades } = await supabaseClient.rpc('get_student_grades', { query_student_id: studentId, query_token: token });
        gradesList = grades || [];

        const { data: stdHws, error: errStdHws } = await supabaseClient.rpc('get_student_homeworks', { query_student_id: studentId, query_token: token });
        studentHomeworksStatus = stdHws || [];

        const { data: hws, error: errHws } = await supabaseClient.from('homeworks').select('*');
        homeworksList = hws || [];

        const { data: cls, error: errCl } = await supabaseClient.from('checklists').select('*');
        checklistsList = cls || [];

        const { data: clRecs, error: errClRecs } = await supabaseClient.rpc('get_student_checklists', { query_student_id: studentId, query_token: token });
        checklistRecordsList = clRecs || [];

        const { data: progress, error: errProgress } = await supabaseClient
            .from('student_game_progress')
            .select('*')
            .eq('student_id', studentId);
        gameProgressList = progress || [];

        try {
            const { data: photos, error: errPhotos } = await supabaseClient.rpc('get_student_photos', { query_student_id: studentId, query_token: token });
            if (!errPhotos && photos) {
                studentHomeworkPhotosList = photos;
            } else {
                studentHomeworkPhotosList = [];
            }
        } catch (photoErr) {
            studentHomeworkPhotosList = [];
        }

        renderDashboard();
        renderReport();
        setPortalHwDateFilter('today');
        renderChecklists();
        updateStarsAndBells();

        registerLastVisited(studentId, token, false);

    } catch (e) {
        if (!navigator.onLine) {
            showError("آفلاین شدی! لطفاً اینترنتت رو چک کن.");
        } else {
            showError("توی دریافت اطلاعات از دیتابیس خطایی پیش اومده.");
        }
    }
}

async function refreshGameProgress() {
    if (!supabaseClient || !studentData || isUploadingActive) return;
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    try {
        const { data: progress } = await supabaseClient
            .from('student_game_progress')
            .select('*')
            .eq('student_id', studentData.id);
        if (progress) {
            gameProgressList = progress;
        }
        try {
            const { data: photos } = await supabaseClient.rpc('get_student_photos', { query_student_id: studentData.id, query_token: token });
            if (photos) {
                studentHomeworkPhotosList = photos;
            }
        } catch (photoErr) {
            console.error(photoErr);
        }
        const { data: stdHws } = await supabaseClient.rpc('get_student_homeworks', { query_student_id: studentData.id, query_token: token });
        if (stdHws) {
            studentHomeworksStatus = stdHws;
        }

        renderDashboard();
        renderHomeworks();
        updateStarsAndBells();

        registerLastVisited(studentData.id, token, false);
    } catch (e) {
        console.error(e);
    }
}

document.addEventListener('visibilitychange', function() {
    if (document.visibilityState === 'visible') {
        refreshGameProgress();
    }
});

window.addEventListener('focus', function() {
    refreshGameProgress();
});