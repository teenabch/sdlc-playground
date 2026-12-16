# Intent: the Pursuit MVP

## Problem

Someone looking for a job keeps track of their search in spreadsheets, browser bookmarks, inboxes and their head. They can't see at a glance which companies they've applied to, who they've spoken to, where each application stands, what happened last with a recruiter, which applications have gone quiet or what they need to do next. Follow-ups slip, interviews collide, and it's hard to tell whether the search is working.

## Proposed outcome

Pursuit is a job search manager: a personal CRM for one job seeker, running on their own computer. It treats a job search like a sales pipeline, where the "deals" are applications and the "customers" are companies. It should feel sharp, modern and calm, and be a pleasure to open every morning of a stressful search.

### Five sections

- **Dashboard**, the landing page: how the search is going at a glance. Applications sent week by week, how many reached a response, an interview and an offer, a funnel showing how many applications reach each stage, upcoming interviews, recent activity, and the follow-ups that are coming up or overdue. It should be visually stunning, with at least a line chart, a bar chart and a visual of the pipeline. Which figures each one shows, and how, is the designer's call.
- **Companies**: the organizations the job seeker is interested in or has applied to. Open one to see its contacts and applications.
- **Contacts**: the people met along the way: recruiters, hiring managers, interviewers, referrers and people in their network, with a filter by role. Open one to see their company and a timeline of everything that has happened with them.
- **Applications**: the roles being pursued, with each one's stage, company, salary range, date applied and next step. Open one to see its details, the job description and its timeline. An application with no activity for 14 days or more stands out as gone quiet, in the table and on its pipeline card.
- **Pipeline**: the applications as cards on a board, one column per stage. Drag a card to another column to change its stage, or within a column to change its place, for example to rank by preference; a card can be dropped anywhere in a column, and it stays where it was dropped. A new application can be added straight into a column, at that stage. The board shows how many applications are active and each column shows its own count, and the figures change as soon as a card moves.

Every table has a search box, columns you can sort by clicking their headings, a way to add a new record, and edit and delete on each row. Deleting asks first, and says what will happen to the records linked to the one being deleted.

From any contact or application you can log an activity (a note, call, email or interview) and give it a follow-up date. An interview has a date and time and shows on the dashboard as upcoming until it has passed. A follow-up shows on the dashboard as a task until it's marked done. Activities can be edited and deleted too. When an application moves to another stage, including Offer, Rejected or Withdrawn, an entry such as "Moved from Applied to Interviewing" appears in its timeline and in the dashboard's recent activity by itself.

### Four kinds of record

- **Company**: an organization the job seeker might work for. Name, website, industry, location, size, and notes. A company has many contacts and many applications.
- **Contact**: a person met during the search. Name, email, phone, LinkedIn URL, job title, the company they belong to, and a role (recruiter, hiring manager, interviewer, referrer or network).
- **Application**: a role being pursued. Job title, the company and the main contact it is with, its stage (Saved, Applied, Screening, Interviewing, Offer, Accepted, Rejected or Withdrawn), the salary range in US dollars, the work arrangement (remote, hybrid or on-site), the job posting URL, the job description, the date applied, an interest rating from 1 to 5, and the date it was decided, if it has been.
- **Activity**: something that happened, or needs to happen, with a contact or application. Type (note, call, email or interview), the contact or application it relates to, a description and when it happened, and optionally a follow-up date and whether it's done.

### Sample data

Pursuit comes with realistic sample data, so every screen looks alive the first time it starts: companies across several industries, contacts in every role, applications at every stage (including some rejected and withdrawn over the past weeks, an offer or two, a few gone quiet), and activities with interviews coming up and follow-ups due soon and overdue.

### Look and feel

The look follows Pursuit's brand guidelines, which take priority over any general design guidance. The MVP is light mode, designed for a laptop or desktop screen.

## Affected users and systems

- One job seeker, using Pursuit on their own computer every day during their search.
- No other systems are involved yet.

## Constraints

- The technology in `docs/TECH_STACK.md`.
- It runs locally with one documented command that works on Mac, Linux and Windows, and needs no internet connection to use.
- Every change is kept: it's still there after a browser refresh, and every time the app starts it shows every change made before.
- One documented command resets the data to the sample data, to start again from scratch.
- Not in the MVP: sign-in, user accounts or several users; a dark mode or a layout for phones; AI features such as tailoring a resume or scoring a job description; scraping or importing job postings; email, calendar or LinkedIn integrations; storing resume or cover letter files; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the pipeline stages; importing or exporting data.

## Success criteria

1. Someone non-technical can start Pursuit with the one documented command, open it in a browser and land on the dashboard, with sample data on every screen.
2. Companies, contacts and applications can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first. The reset command brings back the sample data.
3. Contacts can be filtered by role, and each record's page shows the records it's linked to.
4. Dragging an application to another column on the pipeline changes its stage, and the applications list shows it. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' counts change as soon as the card moves. An application added in a column starts at that stage, and applications gone quiet stand out.
5. An activity, interview or follow-up logged on a contact or application appears in its timeline, newest first, and so does an entry for each change of stage. Interviews show on the dashboard as upcoming until they've passed, and follow-ups as upcoming or overdue until they're marked done.
6. The dashboard's figures match the data, and they reflect an application moved to Offer or a new follow-up.
7. Every screen is sharp, modern and professional, and follows the brand. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
8. Before it's called done, someone has used it end to end in a real browser, the way a job seeker would: every section and every action above, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough.

## Open questions

- Is 14 days the right threshold for "gone quiet", and should it differ by stage?
- Should Accepted, Rejected and Withdrawn appear on the board, or be hidden behind a toggle once the board gets busy?
- Attaching resume versions, AI help with applications, and syncing with email or a calendar are for a later intent.
