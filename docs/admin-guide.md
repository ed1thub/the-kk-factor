# Admin guide

How to run The KK Factor day to day from the content manager (CMS): articles, media, live updates and user accounts. It is written for Admins and Editors and needs no technical knowledge. Task T3.16, US-14.

Setting up and releasing the site is described in [staging.md](staging.md) and [production.md](production.md).

- [1. Who can do what](#1-who-can-do-what)
- [2. Open the CMS](#2-open-the-cms)
- [3. Articles](#3-articles)
- [4. Media library](#4-media-library)
- [5. Live updates](#5-live-updates)
- [6. Users](#6-users)
- [7. Scheduling](#7-scheduling)
- [8. When something does not work](#8-when-something-does-not-work)

## 1. Who can do what

| Action | Reader | Editor | Admin |
| --- | --- | --- | --- |
| Open the CMS | No | Yes | Yes |
| Write, edit and publish articles | No | Yes | Yes |
| Take a published article off the site | No | No | Yes |
| Upload and delete media | No | Yes | Yes |
| Open live stories and post updates | No | Yes | Yes |
| Manage user accounts | No | No | Yes |

Every new account is a Reader. An Admin gives a person the Editor or Admin role (Section 6).

## 2. Open the CMS

1. Select **Log in** at the top of the site, then enter your email address and password.
2. Select the round button with your initials.
3. Select **Content manager (CMS)**.

The menu shows every part of the CMS. The numbers beside the names show how many items each part has. On a phone, open the menu with the button at the top left. **Back to website** returns to the public site.

![CMS dashboard with the menu, the figures and the chart](images/admin-guide/dashboard.png)

After five wrong passwords, logging in with that email address is blocked for 15 minutes.

To log out, go back to the website, select your initials, then **Log out**. Always do this on a shared computer.

The dashboard shows what is happening in the CMS:

- **Published in 7 days**, **Drafts**, **Live stories** and **Media files**: select a figure to open its list. **Published in 7 days** opens all published articles.
- **Articles published**: choose 7 or 30 days. Point at a bar, or tap it, to see the number for that day.
- **Published by category**: the published articles of each category.
- **Needs attention**: drafts nobody has changed for a week, and live stories without an update for three hours.
- **Continue writing**: the five drafts that were changed last. Select one to open it. **All drafts** shows the rest.
- **Recent activity**: the last five changes and who made them. Only Admins see changes to accounts.

The dashboard does not show how many people read an article, because the site does not collect that.

## 3. Articles

### Statuses

| Status | Can readers see it? |
| --- | --- |
| Draft | No |
| Published | Yes |
| Unpublished | No; it was online before |

### Write and publish

1. Select **New article**.
2. Fill in **Title** (up to 200 characters), **Summary** (up to 500) and **Category**.
3. Under **Cover picture**, select **Choose picture**. Select one from the media library, or open the tab **Upload** and add a new one (Section 4). An uploaded picture becomes the cover at once. **Change picture** and **Remove** are there afterwards.
4. Tick **Breaking news** only for urgent stories. The newest breaking story is shown in the bar at the top of the site, and all of them are on the Breaking News page.
5. Write the text. Use the buttons above it for bold, headings, lists and quotes.
6. Select **Save draft** to keep it private, or **Publish now** to put it online.

![Article editor with the text on the left, and the category, cover and buttons beside it](images/admin-guide/article-editor.png)

![Window to choose a cover picture](images/admin-guide/cover-picture.png)

- **Add a link:** select the words, then the chain button. Type the full address in **Link URL** (it must start with `https://`) and select **Add link**. To take a link away, click in it, then select the chain button and **Remove link**. A full `https://` address that you paste becomes a link by itself.
- **Preview** shows the article below the form, as readers will see it. It also works before saving.
- If you leave with unsaved changes, the CMS asks first.

### Find and change an article

1. Select **Articles**. The article changed last is at the top.
2. Use the tabs for one status, choose a category, or type part of the title or summary. The filters can be used together, and they stay in the address of the page, so you can send a colleague the link to a list.
3. Select a title to open the article. The arrow button beside a published article shows it on the website.
4. Make the changes and select **Save changes**.

Changes to a published article go live as soon as they are saved.

If a colleague saved the same article while you had it open, your changes are not saved. Copy your text, reload the page and add it again.

### Take an article offline (Admin)

Open the article and select **Unpublish**. Readers can no longer see it. **Publish now** puts it back, with the new date.

The CMS has no button to delete an article. Unpublish it instead.

## 4. Media library

Pictures and sound files are kept in **Media library**.

![Media library with the tabs, the search field and the thumbnails](images/admin-guide/media-library.png)

### Find a file

- The tabs **All**, **Pictures** and **Audio** show one kind of file, with the number of files.
- Type part of the file name in **Search file name**.
- Select a file to see it large, or to listen to it, with its details. The arrow buttons go to the next file on the same page of the list.

### Upload

1. Select **Upload**, then choose the file or drop it on the box.
2. For a picture, write the **Alt text**: one sentence that says what the picture shows. Screen readers read it to people who cannot see it.
3. Select **Upload**.

| Type | Largest size |
| --- | --- |
| JPG, PNG or WebP picture | 5 MB |
| MP3 sound file | 20 MB |

Only upload files that the organisation owns or has a licence to use. Alt text cannot be changed later; upload the picture again if it is wrong.

An uploaded MP3 does not appear in the music player by itself. Adding a track there is a technical task.

### Delete

Select the bin next to the file, or **Delete** in its large view, then **Delete permanently**. This cannot be undone. A file that is used by an article or a music track cannot be deleted; remove it from there first.

## 5. Live updates

Use a live story for news that is still developing, with short posts as things happen.

### Open a story

1. Select **Live updates**, then **New live story**.
2. Type a **Title**. If there is a full article, choose it under **Linked article**. Only published articles are listed.
3. Select **Open story**. The story is public from this moment.

### Post an update

1. Open the story from the list.
2. Write the text under **Post an update**, up to 2,000 characters, paragraphs and line breaks included. A blank line starts a new paragraph.
3. Read it again, then select **Post update**.

**A posted update cannot be changed or deleted.** Correct a mistake with a new update.

![Live story with the form for a new update](images/admin-guide/live-story.png)

Updates from colleagues appear when you post or reload the page.

If you see "No answer from the server", look in the list of updates before you post again. The update may have been saved.

### Close or change a story

- **Close story** ends it: no more updates can be posted. **Reopen story** starts it again.
- **Edit details** changes the title or the linked article.
- Closed stories are under the tab **Closed**.

The public page where readers follow live stories is not built yet (T3.02).

## 6. Users

Only Admins see **Users**. The tabs **Admins**, **Editors** and **Readers** each show the accounts with that role, with their number. Search by name or email; the numbers then show how many match in each tab.

![Users page with the three role tabs and the table of accounts](images/admin-guide/users.png)

### Add an Editor or Admin

1. Ask the person to register on the site. Accounts cannot be made in the CMS.
2. In the **Readers** tab, find the person.
3. Choose the new **Role**, then select **Change role**.

The new role works straight away. Give the Admin role to few people: an Admin can change every account, including yours.

### Suspend an account

1. Select the button with three dots beside the person, then **Suspend**.
2. Choose **Indefinitely** or **For a number of days** (1 to 3650).
3. Select **Suspend**.

The person is logged out at once and cannot log in until the suspension ends. **Change suspension**, in the same menu, changes the days or offers **Lift suspension**.

### Delete an account

Select the button with three dots beside the person, then **Delete** and **Delete permanently**. This cannot be undone. The account and its playlists are removed. Articles, live updates and uploads stay, with the person's name on the articles and updates. If you are not sure, suspend the account instead.

You cannot suspend or delete your own account, and there must always be at least one Admin.

There is no password reset. A person who forgot the password needs a new account with another email address, or an Admin deletes the old account first so that the same address can register again.

## 7. Scheduling

The CMS cannot schedule anything yet: articles go online only with **Publish now**. This section is written when the schedule screen (T3.08) is finished.

## 8. When something does not work

| Message or problem | What to do |
| --- | --- |
| "Your session has ended" | Log in again in another browser tab, come back and try again. Your text is still on the page |
| "Too many login attempts" | Wait for the time shown, then try again |
| "This account is suspended" | Ask an Admin |
| "403 - Access forbidden" | Your account is a Reader. Ask an Admin for the Editor role |
| "The article was changed by someone else" | Copy your text, reload the page, and add it again |
| "This file is used by an article or a music track" | Remove the file from the article first |
| "Its content does not match its file type" | The file was renamed or is damaged. Save it again as JPG, PNG, WebP or MP3 |
| "The server could not be reached" | Check your internet connection and try again |

If the problem stays, tell the person who maintains the site what you did, the exact message, and the time.
