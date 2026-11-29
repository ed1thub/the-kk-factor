const User = require('../models/User')
const bcrypt = require('bcrypt')

// Used to reduce timing differences when an email does not exist.
const dummyHash = bcrypt.hashSync(
  'dummy-password-for-timing',
  User.SALT_ROUNDS,
)

// POST /api/auth/register
async function register(req, res, next) {
  try {
    const { name, email, password } = req.body

    const existingUser = await User.findOne({ email })

    if (existingUser) {
      return res.status(409).json({
        error: 'Email already registered',
      })
    }

    const passwordHash = await User.hashPassword(password)

    const user = await User.create({
      name,
      email,
      passwordHash,
      role: 'reader',
    })

    return res.status(201).json({
      message: 'User registered successfully',
      user: user.toPublicJSON(),
    })
  } catch (err) {
    // Handles duplicate emails even when requests arrive concurrently.
    if (err.code === 11000) {
      return res.status(409).json({
        error: 'Email already registered',
      })
    }

    return next(err)
  }
}

// POST /api/auth/login
async function login(req, res, next) {
  try {
    const { email, password } = req.body

    const user = await User.findOne({ email }).select('+passwordHash')

    const passwordMatches = user
      ? await user.comparePassword(password)
      : await bcrypt.compare(password, dummyHash)

    if (!user || !passwordMatches) {
      return res.status(401).json({
        error: 'Invalid email or password',
      })
    }

    // JWT tokens and authentication cookies will be added in T1.09.
    return res.status(200).json({
      message: 'Login successful',
      user: user.toPublicJSON(),
    })
  } catch (err) {
    return next(err)
  }
}

module.exports = { register, login }
