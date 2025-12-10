/*
Password Reset Confirmation Component
*/
import { passwordResetConfirm } from '../../services/auth.js'

export const ResetPassword = (uid, token) => {
    const container = document.createElement('div')
    container.className = 'min-h-screen flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-slate-50'

    const card = document.createElement('div')
    card.className = 'max-w-md w-full space-y-8 bg-white p-10 rounded-2xl shadow-xl border border-slate-100'

    const header = document.createElement('div')
    header.className = 'text-center'
    header.innerHTML = `
    <h2 class="text-3xl font-bold text-slate-900 tracking-tight">Reset Password</h2>
    <p class="mt-2 text-sm text-slate-600">Enter your new password below</p>
  `

    const form = document.createElement('form')
    form.className = 'mt-8 space-y-6'

    const passwordGroup = document.createElement('div')
    passwordGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">New Password</label>
    <input type="password" id="password" required class="input-field" placeholder="••••••••" />
  `

    const confirmGroup = document.createElement('div')
    confirmGroup.innerHTML = `
    <label class="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
    <input type="password" id="password_confirm" required class="input-field" placeholder="••••••••" />
  `

    const submitBtn = document.createElement('button')
    submitBtn.type = 'submit'
    submitBtn.className = 'w-full btn-primary py-2.5 text-sm font-semibold shadow-lg shadow-primary-500/20'
    submitBtn.textContent = 'Set New Password'

    const messageDiv = document.createElement('div')
    messageDiv.className = 'text-center text-sm min-h-[20px]'

    form.appendChild(passwordGroup)
    form.appendChild(confirmGroup)
    form.appendChild(submitBtn)
    form.appendChild(messageDiv)

    form.onsubmit = async (e) => {
        e.preventDefault()
        const p1 = form.querySelector('#password').value
        const p2 = form.querySelector('#password_confirm').value

        if (p1 !== p2) {
            messageDiv.className = 'text-center text-sm text-red-600 mt-2'
            messageDiv.textContent = 'Passwords do not match'
            return
        }

        submitBtn.disabled = true
        submitBtn.innerHTML = '<span class="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full mr-2"></span> Updating...'
        messageDiv.textContent = ''

        try {
            await passwordResetConfirm(uid, token, p1, p2)

            header.innerHTML = `
          <h2 class="text-3xl font-bold text-green-600 tracking-tight">Success!</h2>
          <p class="mt-4 text-slate-600">Your password has been reset.</p>
          <div class="mt-6">
              <a href="#login" class="btn-primary py-2 px-4 rounded shadow">Login with new password</a>
          </div>
      `
            form.remove()

        } catch (error) {
            console.error(error)
            messageDiv.className = 'text-center text-sm text-red-600 mt-2'
            const data = error.response?.data
            if (data && data.detail) {
                messageDiv.textContent = data.detail
            } else if (data && data.non_field_errors) {
                messageDiv.textContent = data.non_field_errors.join(' ')
            } else {
                messageDiv.textContent = 'Failed to reset password. Link may be invalid or expired.'
            }
            submitBtn.disabled = false
            submitBtn.textContent = 'Set New Password'
        }
    }

    card.appendChild(header)
    card.appendChild(form)
    container.appendChild(card)

    return container
}
