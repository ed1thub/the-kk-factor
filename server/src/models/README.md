# Folder notes

Mongoose schemas. `User.js` (T1.08) is the User model: unique email, bcrypt password hash and the Admin, Editor and Reader roles; public registration always creates Readers. Every other model is specified in [docs/architecture/data-model.md](../../../docs/architecture/data-model.md) (T1.06); each task builds the models it needs from there, starting with `Category.js` and `Article.js` in T1.13.
