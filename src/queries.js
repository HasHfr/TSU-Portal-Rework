import { ApiError, ask, fetchedAt, load, post, unexpected } from './api.js';
import { KIND, minutes } from './domain.js';
import { isGeorgian } from './i18n.js';
import { currentUser } from './store.js';

const MIN = 60e3;
const HOUR = 60 * MIN;
const list = (x) => (Array.isArray(x) ? x : []);
// For parts a page can do without. An answer we can't read is never one of them.
const orElse = (value) => (e) => {
  if (e.message === 'shape') throw e;
  return value;
};
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/* Rooms: a flat tree of building, floor, room, sector */

const fetchRooms = async () => Object.fromEntries((await ask('Sheared/GetClassRooms', null, [{ id: 'id', parentid: 'id?', text: 'text?', typeId: 'number' }])).map((r) => [r.id, [r.parentid, clean(r.text), r.typeId]]));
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

const SLOT = { timetableId: 'id', enrollId: 'id', weekId: 'weekday?', date: 'date?', startTime: 'time', endTime: 'time', syllabusName: 'text', lectureTypeName: 'text?', classRoomsId: 'id?' };
export const timetable = {
  key: 'timetable',
  ttl: 30 * MIN,
  fetch: async () => {
    const path = 'Registration/GetSelectedCoursesTimeTable';
    const rows = await ask(path, {}, [SLOT]);
    if (rows.some((s) => s.weekId == null && !s.date)) throw unexpected(path, 'A class has neither a weekday nor a date');
    return rows.map((s) => ({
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
    }));
  },
};

export const exams = {
  key: 'exams',
  ttl: 30 * MIN,
  fetch: async () =>
    (await ask('Registration/GetExamTimeTable', {}, [{ examTimeTableId: 'id', enrollId: 'id', date: 'date?', syllabusName: 'text', examTypeName: 'text?', roomId: 'id?' }]))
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
    const row = { id: 'id', eduProcessTypeId: 'number', eduProcessCaption: 'text?', startDateTime: 'date', endDateTime: 'date' };
    return (await ask('InformationBoard/GetEduProcessInfo', null, [{ facultyId: 'id', eduProcessList: [row] }]))
      .filter((p) => p.facultyId === mine)
      .flatMap((p) => p.eduProcessList)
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

const GROUPS = [{ lectureId: 'id' }];
const MARKS = {
  evaluationHeader: [{ syllabusComponentTimeTableId: 'id?', componentName: 'text?', typeId: 'number', maxMark: 'number' }],
  studentListOnLecture: [{ ed: 'id', eM: ['number?'] }],
};
async function breakdown(row, lectureId) {
  if (!lectureId) {
    const groups = await ask('StudentEvaluation/GetStudentSelectedGruops', row.id, GROUPS);
    lectureId = groups[0]?.lectureId;
    if (!lectureId) return [];
  }
  const path = 'StudentEvaluation/GetStudentEvaluationListOnLecture';
  const ev = await ask(path, {
    courseId: row.courseId,
    groupId: lectureId,
    lacureTypeId: -1,
    enrollId: row.id,
  }, MARKS);
  // Marks are matched to their parts by position, so both lists have to line up.
  const me = ev.studentListOnLecture.find((s) => s.ed === row.id);
  if (!me && ev.studentListOnLecture.length) throw unexpected(path, 'The marks belong to another enrolment');
  if (me && me.eM.length !== ev.evaluationHeader.length) throw unexpected(path, 'There are more or fewer marks than parts');
  return ev.evaluationHeader.map((h, i) => ({
    id: h.syllabusComponentTimeTableId ?? h.componentOnSyllabusId,
    name: clean(h.componentName),
    kind: KIND[h.typeId] ?? 'other',
    max: h.maxMark,
    gate: h.precondition,
    mark: me?.eM[i] ?? null,
  }));
}

export const breakdownOf = (course) => ({
  key: 'parts:' + course.id,
  ttl: 24 * HOUR,
  fetch: () => breakdown({ id: course.id, courseId: course.courseId }, course.groups?.[0]),
});

const CARD = { studentProfile: [{ id: 'id', courseId: 'id', subjectName: 'text', credit: 'number', sumMark: 'number?', enrollStatusId: 'number', lecturerName: 'text?' }] };
export const courses = {
  key: 'courses',
  ttl: 3 * MIN,
  fetch: async () => {
    const [card, chosen] = await Promise.all([
      ask('Card/StudentProfile', 1, CARD),
      ask('Registration/GetStudentCurrentSessionSelectedCourses', {}, [{ enrollId: 'id', syllabusId: 'id?', selectedGroups: 'list?' }]).catch(orElse([])),
    ]);
    const bySel = new Map(chosen.map((c) => [c.enrollId, c]));
    return Promise.all(
      card.studentProfile.map(async (r) => {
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
          comps: current ? await breakdown(r, sel?.selectedGroups?.[0]).catch(orElse([])) : null,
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
    const groups = await ask('StudentEvaluation/GetStudentSelectedGruops', course.id, GROUPS);
    const sets = await Promise.all(
      groups.map(async (g) => (await ask('StudyMaterial/GetStudyMaterialByGroups', g.lectureId, [{ id: 'id', fileName: 'text?', fileStreamId: 'text?' }])).map((m) => ({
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
  fetch: async () => (await ask('Sheared/GetSyllabusDocuments', id, [{ documnetId: 'id', documentName: 'text?' }])).map((d) => ({ id: d.documnetId, name: clean(d.documentName) })),
});
export const fileUrl = (id) => '/api/Sheared/FileDownload?fileInfo=' + encodeURIComponent(id);
export const imageUrl = (id) => '/api/Sheared/FileImage?fileInfo=' + encodeURIComponent(id);

/* Programme */

const NODE = { id: 'id', parentId: 'id?', caption: 'text?', structTypeId: 'number', minDoneCredits: 'number?', creditVolume: 'number?', doneCreditsByStudent: 'number?', done: 'flag' };
export const programme = (main) => ({
  key: 'programme:' + main,
  ttl: 12 * HOUR,
  fetch: async () => {
    const path = 'StudyPrograms/GetStudyProgramStrucutre';
    const p = await ask(path, main, { programName: 'text?', data: [NODE] });
    const rows = p.data;
    if (rows.length && !rows.some((r) => r.parentId === null)) throw unexpected(path, 'No module is at the top level');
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
    return { name: clean(p.programName), done: !!p.done, modules: (kids.get(null) ?? []).map(build) };
  },
});

/* Mail */

export const PAGE = 20;
const MAIL = {
  count: 'number',
  categoryGroup: [{ correspondeceTypeId: 'id', caption: 'text?', count: 'number' }],
  statementData: [{ coresspondenceId: 'number', coresspondenceDataId: 'id', correspondenceSubject: 'text?', fName: 'text?', sName: 'text?', createDate: 'date', readStatus: 'flag?' }],
};
export const mailbox = (direction, page, type = null) => ({
  key: `mail:${direction}:${type}:${page}`,
  ttl: 2 * MIN,
  fetch: async () => {
    const r = await ask('Correspondence/GetIncomingOutgonigCorrespondence', {
      correspondenceDirection: direction, correspondenceStatusId: null, programId: null, subProgramId: null,
      correspondenceTypeId: type, courseId: null, courseName: null, directionId: null, importent: null,
      studyLevelId: null, studentStatusId: null, personStatus: 1, read: null, pn: null, faculty: null,
      fName: null, sName: null, index: page, take: PAGE,
    }, MAIL);
    return {
      count: r.count,
      types: r.categoryGroup.map((c) => ({ id: c.correspondeceTypeId, name: clean(c.caption), count: c.count })),
      items: r.statementData.map((m) => ({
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
    const shape = { correspondenceData: { correspondenceDescription: 'text?' }, correspondencAttachments: 'list?' };
    const r = m.id > 0 ? await ask('Correspondence/GetCorrespondence', m.id, shape) : await ask('Correspondence/GetCorrespondenceFromData', m.dataId, shape);
    return {
      html: r.correspondenceData.correspondenceDescription ?? '',
      files: list(r.correspondencAttachments).map((f) => ({ id: f.fileId ?? f.fileStreamId, name: clean(f.fileName) })).filter((f) => f.id),
    };
  },
});
// Only the count. An empty answer is a failure, not an empty inbox.
export const unread = {
  key: 'unread',
  ttl: MIN,
  fetch: async () => {
    const n = await post('Correspondence/UnReadCorrespondence', null);
    if (n == null) throw new ApiError('server');
    if (!Number.isFinite(n)) throw unexpected('Correspondence/UnReadCorrespondence', 'The count is not a number');
    return n;
  },
};

/* Notices */

const BOARD = { informationBoardList: [{ id: 'id', infoTypeId: 'number', headerText: 'text', shortText: 'text?', publishDateTime: 'date' }] };
export const notices = {
  key: 'notices',
  ttl: 15 * MIN,
  fetch: async () =>
    (await ask('InformationBoard/GetInfoList', { take: 50, skip: 0 }, BOARD)).informationBoardList.map((n) => ({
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
    const n = await ask('InformationBoard/GetInfoDataUserView', id, { fullText: 'text?' });
    return { html: n.fullText || '' };
  },
});

/* Finances */

const BILLS = { debt: 'number?', paymentList: [{ id: 'id', studyYear: 'text?', payment: 'number?', sumPay: 'number?', finGranSum: 'number?', leftPayment: 'number?', currencyCaption: 'text?' }] };
const GRANTS = [{ id: 'id', grantTypeCaption: 'text?', sessionDuration: 'number?', sessionDurationRemaining: 'number?', sessionTransaction: 'number?' }];
export const finance = {
  key: 'finance',
  ttl: 20 * MIN,
  fetch: async () => {
    const [s, grants] = await Promise.all([ask('StudentFinance/GetStudentPaymentSessions', {}, BILLS), ask('StudentFinance/GetStudentGrants', null, GRANTS)]);
    return {
      debt: s.debt ?? 0,
      sessions: s.paymentList.map((p) => ({
        id: p.id, year: clean(p.studyYear), semester: clean(p.studySemester), type: clean(p.paymentType), status: clean(p.paymentStatus),
        charge: p.payment ?? 0, paid: p.sumPay ?? 0, grant: p.finGranSum ?? 0, left: p.leftPayment ?? 0, currency: clean(p.currencyCaption),
      })),
      grants: grants.map((g) => ({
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
      ask('StudentFinance/GetStudentPaysOnSemesterPayment', sessionId, [{ id: 'id', payMoney: 'number?', payDateTime: 'date' }]),
      ask('StudentFinance/GetStudentDebtDistributions', sessionId, { studentFinDebtDistributionList: 'list?' }).catch(orElse(null)),
    ]);
    return {
      list: pays.map((p) => ({ id: p.id, from: clean(p.payerTypeCaption), date: p.payDateTime, amount: p.payMoney ?? 0, currency: clean(p.currencyCaption) })),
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
      ask('Registration/EnabledRegistrationStatus', {}, [{ status: 'flag' }]).catch(orElse([])),
      ask('Notice/GetNoticeCategories', { isActive: true }, 'list').catch(orElse([])),
      ask('MobilityProcess/GetActiveProcess', {}, 'object?').catch(orElse(null)),
      ask('Quiz/QuizList', null, 'list').catch(orElse([])),
    ]);
    // The portal treats registration as open only when every process allows it.
    return { registration: reg.length > 0 && reg.every((r) => r.status), certificates: certs.length, mobility: !!mob, quizzes: quiz.length };
  },
};
// Personal numbers and addresses stay in memory only.
export const profile = { key: 'profile', ttl: HOUR, volatile: true, fetch: () => ask('Profile/StudentAnkData', null, { person: { defaultFirstName: 'text', defaultLastName: 'text' }, student: { fakulty: 'text?', studyLevel: 'text?', primaryStudyProgramName: 'text?', studyStatus: 'text?' }, personOrders: 'list?' }) };

/* What a query is called in messages, and where the classic portal shows the same thing */

const ABOUT = {
  timetable: ['dataTimetable', '/schedule'], exams: ['exams', '/schedule'], rooms: ['dataRooms', '/schedule'], deadlines: ['dataDeadlines', '/'],
  courses: ['scores', '/card'], parts: ['scores', '/card'], materials: ['materials', '/registration'], syllabus: ['syllabus', '/registration'],
  programme: ['program', '/program'], mail: ['mail', '/mail'], message: ['mail', '/mail'], notices: ['notices', '/'], notice: ['notices', '/'],
  finance: ['finance', '/finance'], payments: ['payments', '/finance'], services: ['services', '/'], profile: ['profile', '/profile'],
};
export const about = (key) => {
  const [name, path] = ABOUT[key?.split(':')[0]] ?? ['classic', '/'];
  return { name, path };
};
