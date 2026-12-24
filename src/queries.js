import { ApiError, fetchedAt, load, post } from './api.js';
import { KIND, minutes } from './domain.js';
import { isGeorgian } from './i18n.js';
import { currentUser } from './store.js';

const MIN = 60e3;
const HOUR = 60 * MIN;
const list = (x) => (Array.isArray(x) ? x : []);
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/* Rooms: a flat tree of building, floor, room, sector */

const fetchRooms = async () => Object.fromEntries(list(await post('Sheared/GetClassRooms', null)).map((r) => [r.id, [r.parentid, clean(r.text), r.typeId]]));
export const rooms = { key: 'rooms', ttl: 7 * 24 * HOUR, fetch: fetchRooms };

export function place(tree, id) {
  const out = {};
  for (let r = tree?.[id], guard = 0; r && guard < 8; r = tree[r[0]], guard++) {
    if (r[2] === 1) out.building = r[1];
    else if (r[2] === 2) out.floor = r[1];
    else if (r[2] === 9) out.sector = r[1];
    else out.room = r[1];
  }
  out.text = [out.building, out.floor, out.room].filter(Boolean).join(', ');
  out.short = [out.building, out.room].filter(Boolean).join(', ');
  return out;
}

/* Timetable */

export const timetable = {
  key: 'timetable',
  ttl: 30 * MIN,
  fetch: async () =>
    list(await post('Registration/GetSelectedCoursesTimeTable', {})).map((s) => ({
      id: s.timetableId,
      enrollId: s.enrollId,
      day: s.weekId,
      date: s.date ? s.date.slice(0, 10) : null,
      start: minutes(s.startTime),
      end: minutes(s.endTime),
      name: clean(s.syllabusName),
      type: clean(s.lectureTypeName),
      lecturer: clean(s.fullName),
      roomId: s.classRoomsId,
      remote: clean(s.remoteRoomDescription || s.remoteRoomType),
      group: clean(s.groupNum),
    })),
};

export const exams = {
  key: 'exams',
  ttl: 30 * MIN,
  fetch: async () =>
    list(await post('Registration/GetExamTimeTable', {}))
      .filter((e) => e.date)
      .map((e) => ({
        id: e.examTimeTableId,
        enrollId: e.enrollId,
        at: e.date,
        duration: e.durationMin || 120,
        name: clean(e.syllabusName),
        type: clean(e.examTypeName),
        roomId: e.sectorId ?? e.roomId,
        seat: e.placeNum,
        remote: clean(e.remoteRoomDescription || e.remoteRoomType),
      })),
};

/* Deadlines for the student's own faculty */

export const deadlines = {
  key: 'deadlines',
  ttl: HOUR,
  fetch: async () => {
    const mine = currentUser()?.student?.facultyId;
    return list(await post('InformationBoard/GetEduProcessInfo', null))
      .filter((p) => p.facultyId === mine)
      .flatMap((p) => list(p.eduProcessList))
      .map((p) => ({ id: p.id, type: p.eduProcessTypeId, name: clean(p.eduProcessCaption), start: p.startDateTime, end: p.endDateTime }));
  },
};

// Teaching runs while teachers can enter class scores, and stops when finals start.
export function term(procs) {
  const teach = procs?.find((p) => p.type === 6);
  if (!teach) return null;
  const finals = procs.find((p) => p.type === 5);
  const start = new Date(teach.start);
  let end = new Date(teach.end);
  if (finals && new Date(finals.start) < end) end = new Date(finals.start);
  return { start, end };
}

/* Courses with their score breakdown */

async function breakdown(row, lectureId) {
  if (!lectureId) {
    const groups = list(await post('StudentEvaluation/GetStudentSelectedGruops', row.id));
    lectureId = groups[0]?.lectureId;
    if (!lectureId) return [];
  }
  const ev = await post('StudentEvaluation/GetStudentEvaluationListOnLecture', {
    courseId: row.courseId,
    groupId: lectureId,
    lacureTypeId: -1,
    enrollId: row.id,
  });
  const me = list(ev?.studentListOnLecture).find((s) => s.ed === row.id) ?? ev?.studentListOnLecture?.[0];
  return list(ev?.evaluationHeader).map((h, i) => ({
    id: h.syllabusComponentTimeTableId ?? h.componentOnSyllabusId,
    name: clean(h.componentName),
    kind: KIND[h.typeId] ?? 'other',
    max: h.maxMark,
    gate: h.precondition,
    mark: me?.eM?.[i] ?? null,
  }));
}

export const breakdownOf = (course) => ({
  key: 'parts:' + course.id,
  ttl: 24 * HOUR,
  fetch: () => breakdown({ id: course.id, courseId: course.courseId }, course.groups?.[0]),
});

export const courses = {
  key: 'courses',
  ttl: 3 * MIN,
  fetch: async () => {
    const [card, chosen] = await Promise.all([
      post('Card/StudentProfile', 1),
      post('Registration/GetStudentCurrentSessionSelectedCourses', {}).catch(() => []),
    ]);
    const bySel = new Map(list(chosen).map((c) => [c.enrollId, c]));
    const rows = list(card?.studentProfile);
    return Promise.all(
      rows.map(async (r) => {
        const sel = bySel.get(r.id);
        const current = !!sel || r.enrollStatusId === 3;
        return {
          id: r.id,
          courseId: r.courseId,
          name: clean((!isGeorgian() && r.subjectNameEng) || r.subjectName),
          lecturers: clean(r.lecturerName).split(/\s*,\s*/).filter(Boolean),
          credit: r.credit,
          type: clean(r.subjectType),
          semester: clean(r.yearSemName) || `${clean(r.yearName)} ${clean(r.semName)}`,
          semesterNo: r.semesterNumber,
          score: r.sumMark,
          letter: r.gradeSimbole,
          status: clean(r.enrollStatus),
          current,
          syllabusId: sel?.syllabusId ?? r.syllabusId,
          groups: list(sel?.selectedGroups),
          comps: current ? await breakdown(r, sel?.selectedGroups?.[0]).catch(() => []) : null,
        };
      }),
    );
  },
};

/* One course */

export const materials = (course) => ({
  key: 'materials:' + course.id,
  ttl: 10 * MIN,
  fetch: async () => {
    const groups = list(await post('StudentEvaluation/GetStudentSelectedGruops', course.id));
    const sets = await Promise.all(
      groups.map(async (g) => list(await post('StudyMaterial/GetStudyMaterialByGroups', g.lectureId)).map((m) => ({
        id: m.id,
        name: clean(m.description) || clean(m.fileName),
        type: clean(m.materialTypeCaption),
        from: clean(g.lectureCaption),
        week: clean(m.weekName),
        fileId: m.fileStreamId,
        link: m.fileLink,
      }))),
    );
    return sets.flat();
  },
});
// Everything teachers have uploaded, course by course. A course that fails is left out.
export const allMaterials = (courses) => {
  const mine = courses.filter((c) => c.current);
  return {
    key: 'files:' + mine.map((c) => c.id).join(),
    ttl: HOUR,
    fetch: async () =>
      (await Promise.all(mine.map((c) => load(materials(c)).then((items) => ({ course: c.id, name: c.name, items, at: fetchedAt(materials(c)) })).catch(() => null)))).filter(Boolean),
  };
};
export const materialFile = (id) => post('StudyMaterial/GetMaterialFileGuidUrlLink', id);

export const syllabus = (id) => ({
  key: 'syllabus:' + id,
  ttl: 24 * HOUR,
  fetch: async () => list(await post('Sheared/GetSyllabusDocuments', id)).map((d) => ({ id: d.documnetId, name: clean(d.documentName) })),
});
export const fileUrl = (id) => '/api/Sheared/FileDownload?fileInfo=' + encodeURIComponent(id);
export const imageUrl = (id) => '/api/Sheared/FileImage?fileInfo=' + encodeURIComponent(id);

/* Programme */

export const programme = (main) => ({
  key: 'programme:' + main,
  ttl: 12 * HOUR,
  fetch: async () => {
    const p = await post('StudyPrograms/GetStudyProgramStrucutre', main);
    const rows = list(p?.data);
    const kids = Map.groupBy ? Map.groupBy(rows, (r) => r.parentId) : rows.reduce((m, r) => m.set(r.parentId, [...(m.get(r.parentId) ?? []), r]), new Map());
    const build = (r) => {
      const children = kids.get(r.id) ?? [];
      const subject = r.structTypeId === 4;
      return {
        id: r.id,
        name: clean(r.caption),
        subject,
        oneOf: r.structTypeId === 6,
        credits: subject ? r.creditVolume || r.minDoneCredits : r.minDoneCredits,
        done: r.done,
        doneCredits: r.doneCreditsByStudent ?? 0,
        semester: r.recomendedSemester,
        season: clean(r.studySemester),
        status: clean(r.status),
        score: r.score,
        syllabusId: r.syllabusId ?? children.findLast?.((c) => c.syllabusId)?.syllabusId ?? null,
        children: subject ? [] : children.map(build),
      };
    };
    return { name: clean(p?.programName), done: !!p?.done, modules: (kids.get(null) ?? []).map(build) };
  },
});

/* Mail */

export const PAGE = 20;
export const mailbox = (direction, page, type = null) => ({
  key: `mail:${direction}:${type}:${page}`,
  ttl: 2 * MIN,
  fetch: async () => {
    const r = await post('Correspondence/GetIncomingOutgonigCorrespondence', {
      correspondenceDirection: direction, correspondenceStatusId: null, programId: null, subProgramId: null,
      correspondenceTypeId: type, courseId: null, courseName: null, directionId: null, importent: null,
      studyLevelId: null, studentStatusId: null, personStatus: 1, read: null, pn: null, faculty: null,
      fName: null, sName: null, index: page, take: PAGE,
    });
    return {
      count: r?.count ?? 0,
      types: list(r?.categoryGroup).map((c) => ({ id: c.correspondeceTypeId, name: clean(c.caption), count: c.count })),
      items: list(r?.statementData).map((m) => ({
        id: m.coresspondenceId,
        dataId: m.coresspondenceDataId,
        subject: clean(m.correspondenceSubject),
        who: clean(`${m.fName ?? ''} ${m.sName ?? ''}`),
        role: clean(m.staffPosition) || clean(m.facultyCaption),
        course: clean(m.syllabusCaption),
        type: clean(m.correspondeceTypeCaption),
        date: m.createDate,
        important: m.importentStatusId === 4,
        read: m.readStatus !== false,
        files: m.haveDocument,
      })),
    };
  },
});
// The portal marks a message as read when it is opened, so this runs only on a click.
export const message = (m) => ({
  key: 'message:' + m.dataId + ':' + m.id,
  ttl: 24 * HOUR,
  volatile: true,
  fetch: async () => {
    const r = m.id > 0 ? await post('Correspondence/GetCorrespondence', m.id) : await post('Correspondence/GetCorrespondenceFromData', m.dataId);
    return {
      html: r?.correspondenceData?.correspondenceDescription ?? '',
      files: list(r?.correspondencAttachments).map((f) => ({ id: f.fileId ?? f.fileStreamId, name: clean(f.fileName) })).filter((f) => f.id),
    };
  },
});
// Only the count. An empty answer is a failure, not an empty inbox.
export const unread = {
  key: 'unread',
  ttl: MIN,
  fetch: async () => {
    const n = await post('Correspondence/UnReadCorrespondence', null);
    if (n == null || !Number.isFinite(Number(n))) throw new ApiError('server');
    return Number(n);
  },
};

/* Notices */

export const notices = {
  key: 'notices',
  ttl: 15 * MIN,
  fetch: async () =>
    list((await post('InformationBoard/GetInfoList', { take: 50, skip: 0 }))?.informationBoardList).map((n) => ({
      id: n.id,
      kind: n.infoTypeId === 4 ? 'guide' : 'news',
      title: clean(n.headerText),
      text: String(n.shortText ?? '').trim(),
      link: n.linkUrl?.length > 5 ? n.linkUrl : null,
      date: n.publishDateTime,
      files: list(n.informationBoardDataFiles).map((f) => ({ id: f.fileStreamId, name: clean(f.fileName) })),
    })),
};
export const notice = (id) => ({
  key: 'notice:' + id,
  ttl: HOUR,
  fetch: async () => {
    const n = await post('InformationBoard/GetInfoDataUserView', id);
    return { html: n?.fullText || '' };
  },
});

/* Finances */

export const finance = {
  key: 'finance',
  ttl: 20 * MIN,
  fetch: async () => {
    const [s, grants] = await Promise.all([post('StudentFinance/GetStudentPaymentSessions', {}), post('StudentFinance/GetStudentGrants', null)]);
    return {
      debt: s?.debt ?? 0,
      sessions: list(s?.paymentList).map((p) => ({
        id: p.id, year: clean(p.studyYear), semester: clean(p.studySemester), type: clean(p.paymentType), status: clean(p.paymentStatus),
        charge: p.payment ?? 0, paid: p.sumPay ?? 0, grant: p.finGranSum ?? 0, left: p.leftPayment ?? 0, currency: clean(p.currencyCaption),
      })),
      grants: list(grants).map((g) => ({
        id: g.id, name: clean(g.grantTypeCaption), number: clean(g.grantNumber), date: g.grantDate, status: clean(g.statusCaption),
        total: g.sessionDuration, left: g.sessionDurationRemaining, amount: g.sessionTransaction, currency: clean(g.currencyCaption),
      })),
    };
  },
};
export const payments = (sessionId) => ({
  key: 'payments:' + sessionId,
  ttl: 20 * MIN,
  fetch: async () => {
    const [pays, plan] = await Promise.all([
      post('StudentFinance/GetStudentPaysOnSemesterPayment', sessionId),
      post('StudentFinance/GetStudentDebtDistributions', sessionId).catch(() => null),
    ]);
    return {
      list: list(pays).map((p) => ({ id: p.id, from: clean(p.payerTypeCaption), date: p.payDateTime, amount: p.payMoney ?? 0, currency: clean(p.currencyCaption) })),
      plan: list(plan?.studentFinDebtDistributionList).length > 0,
    };
  },
});

/* Services and profile */

export const services = {
  key: 'services',
  ttl: 10 * MIN,
  fetch: async () => {
    const [reg, certs, mob, quiz] = await Promise.all([
      post('Registration/EnabledRegistrationStatus', {}).catch(() => null),
      post('Notice/GetNoticeCategories', { isActive: true }).catch(() => null),
      post('MobilityProcess/GetActiveProcess', {}).catch(() => null),
      post('Quiz/QuizList', null).catch(() => null),
    ]);
    // The portal treats registration as open only when every process allows it.
    return { registration: list(reg).length > 0 && reg.every((r) => r.status), certificates: list(certs).length, mobility: !!mob, quizzes: list(quiz).length };
  },
};
// Personal numbers and addresses stay in memory only.
export const profile = { key: 'profile', ttl: HOUR, volatile: true, fetch: () => post('Profile/StudentAnkData', null) };
