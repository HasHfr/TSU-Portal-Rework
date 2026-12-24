# TSU student portal: what exists today

Mapped 2026-12-24 from a signed-in bachelor's account, read-only. Contains no personal data.

- **[seen]** opened in the browser
- **[bundle]** read from the public JS bundle, never called by us

## Stack

- Angular 18.2.4 single-page app with Angular Material and Bootstrap-style markup. One main bundle, no lazy routes seen.
- JSON API on the same origin under `/api/<Controller>/<Action>`. Nearly every call is `POST`, including reads. Spelling mistakes in the names are real (`Sheared`, `Strucutre`, `Outgonig`).
- **Auth:** `POST /api/Auth/Login` returns a user object with a `token`. The app keeps it in `localStorage.currentUser` and sends `Authorization: Bearer <token>`.
- **Errors:** on a failed request with status 401, 404, 302 or 200, the app clears the session and reloads. Our code should not copy the 404 case.
- **Cache:** many responses are cached in `localStorage` with an expiry, under keys like `GetInfoList`.
- **Language:** `1` Georgian, `2` English, `3` Russian. Switching reloads the user from the server, then the page.
- **Theme:** the primary colour is set per faculty through CSS variables (`--primaryColor` and others).

## Pages

| Route | What it is | Main reads | Problems / openings |
|---|---|---|---|
| `/` | Notice board: semester deadlines, news, guides | `InformationBoard/GetEduProcessInfo`, `GetMobEduProcessInfo`, `GetInfoList` | Raw date table, with past and upcoming deadlines looking the same. Nothing personal on the home page. |
| `/card` | Courses, scores, credits, GPA; print and GPA calculator buttons | `Card/StudentProfile` | Summary boxes at the top were blank. Score breakdown is behind a small icon. |
| `/registration` | Course selection, syllabus and materials | `Registration/*` | Closed right now, so only the selected-course list was visible. |
| `/schedule` | Class timetable, exam timetable toggle | `Registration/GetSelectedCoursesTimeTable`, `GetExamTimeTable` | Grouped by course and class type, not by day. You can't see "today" or gaps. |
| `/mobility` | Transfers | `MobilityProcess/GetActiveProcess` | Empty outside the transfer period. |
| `/program` | Degree requirements by module, minor selection | `StudyPrograms/GetStudyProgramStrucutre`, `GetSubProgramList` | Progress shown only as numbers in a table. |
| `/finance` | Charges, payments, schedule, grants | `StudentFinance/*` | Wide table, cut off on narrow screens. |
| `/notice` | Certificates | `Notice/GetNoticeCategories` | Empty for this account. |
| `/mail` | Messages with staff | `Correspondence/*` | Table overflows sideways; subject is off-screen at about 820px. |
| `/profile` | Personal data, contacts, education, orders, documents | `Profile/StudentAnkData`, `TableStructureBuilder/*` | Always in edit mode. |

Routes in the bundle that we did not open: `/quiz`, `/regS` (enrolment from the preparatory programme), `/checkIfDocumentIsValid`.

Not opened yet: score breakdown, study materials, exam timetable, GPA calculator, reading a message.

## Useful data shapes

Field names as the API returns them.

**Course on the card**: `courseId, subjectId, subjectName, subjectNameEng, lecturerName, credit, sumMark, gpa, gradeSimbole, subjectType, subjectStatus, subjectStatusId, semesterNumber, yearName, semName`

**Timetable slot**: `timetableId, groupId, weekId, syllabusName, lectureTypeName, classRoomsId, fullName, dayName, startTime, endTime, date, remoteRoomType, remoteRoomDescription, groupNum`
Rooms are ids. Resolve them through the `Sheared/GetClassRooms` tree (`id, parentid, text, typeCaption, seatPlace`).

**Deadline**: `eduProcessTypeId, eduProcessCaption, startDateTime, endDateTime, isActive`, grouped by faculty

**Programme node**: `id, parentId, caption, structType, status, minDoneCredits, doneCreditsByStudent, creditVolume, done, recomendedSemester, score`

**Payment session**: `studyYear, studySemester, payment, sumPay, finGranSum, leftPayment, currencyCaption, paymentStatus`; totals in `debt, grantDebt`

## Reads worth building on [bundle]

| Need | Call | Body |
|---|---|---|
| Score breakdown groups | `StudentEvaluation/GetStudentSelectedGruops` | enrolment id |
| Score breakdown | `StudentEvaluation/GetStudentEvaluationListOnLecture` | `{courseId, groupId, lacureTypeId, enrollId}` |
| Study materials | `StudyMaterial/GetStudyMaterialByGroups` | lecture id |
| Syllabus files | `Sheared/GetSyllabusDocuments` | syllabus id |
| Exam timetable | `Registration/GetExamTimeTable` | headers object |

## Calls that change something

Never call these while exploring. In the rework, each needs a deliberate click and a confirmation.

- `Registration/SaveStudentSelectedCourse`, `DeleteStudentSelectedCourse`, `SendSubjectRequestMessage`
- `StudyPrograms/SetSecondaryProgram`, `UpdateStudentSpecialization`
- `MobilityProgramRegistration/RegistrEditStudyProgram`, `DeleteSelectedProgram`
- `StudentFinance/AddCreditByStudent`
- `Profile/UpdateStudentAnkByStudentData`, `TableStructureBuilder/SavePersonTableStructure`, `Sheared/UploadDocument`
- `Correspondence/SendCorrespondence`, `Quiz/InsertQuizResult`
- `StudentManuallyEnrollFromPreparation/EnrollStudent`, `UpdateEnrollStudent`, `DeleteEnrollStudent`
- `Auth/ChangePassword`, `Auth/ResetPassword`, `Auth/ResetCodeToEmail`, `Auth/Logout`, `UserChange/ChangeDefaultStudent`

Opening a message may mark it as read, so treat `Correspondence/GetCorrespondence` with care too.
