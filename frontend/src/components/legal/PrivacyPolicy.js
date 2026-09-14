
export const PrivacyPolicy = () => {
  const container = document.createElement('div')
  // Added h-full and overflow-y-auto for scrolling
  container.className = 'w-full h-full overflow-y-auto px-4 sm:px-6 lg:px-8 py-12'

  const content = document.createElement('div')
  content.className = 'max-w-4xl mx-auto prose prose-slate'

  content.innerHTML = `
      <h1>Privacy Policy</h1>
      <p class="text-sm text-gray-500">Last updated: ${new Date().toLocaleDateString()}</p>
  
      <h2>1. Introduction</h2>
      <p>
        Welcome to <strong>Kamil Nowicki</strong> ("I," "my," or "me"). I respect your privacy and am committed to protecting your personal data. 
        This privacy policy will inform you as to how I look after your personal data when you visit my website (regardless of where you visit it from) 
        and tell you about your privacy rights and how the law protects you.
      </p>
  
      <h2>2. Data Controller</h2>
      <p>
        <strong>Kamil Nowicki</strong> is the controller and responsible for your personal data.
        <br>
        <strong>Contact Details:</strong>
        <br>
        Email address: vizu@vizu.ink
        <br>
        Address: 84-240 Reda, Olimpijska 12, Poland
      </p>
  
      <h2>3. The Data I Collect</h2>
      <p>I may collect, use, store and transfer different kinds of personal data about you which I have grouped together as follows:</p>
      <ul>
        <li><strong>Identity Data:</strong> includes first name, last name, username or similar identifier.</li>
        <li><strong>Contact Data:</strong> includes email address.</li>
        <li><strong>Technical Data:</strong> includes internet protocol (IP) address, your login data, browser type and version, time zone setting and location, browser plug-in types and versions, operating system and platform.</li>
        <li><strong>Usage Data:</strong> includes information about how you use my website, products and services (e.g., generated mockups).</li>
      </ul>
  
      <h2>4. How I Use Your Data</h2>
      <p>I will only use your personal data when the law allows me to. Most commonly, I will use your personal data in the following circumstances:</p>
      <ul>
        <li>To register you as a new user.</li>
        <li>To provide my mockup generation services to you.</li>
        <li>To manage my relationship with you.</li>
        <li>To improve my website, services, and user experience.</li>
      </ul>
  
      <h2>5. Cookies</h2>
      <p>
        I use cookies to distinguish you from other users of my website. This helps me to provide you with a good experience when you browse my website and also allows me to improve the site. 
        You can set your browser to refuse all or some browser cookies, or to alert you when websites set or access cookies. 
        If you disable or refuse cookies, please note that some parts of this website may become inaccessible or not function properly.
      </p>
  
      <h2>6. Third-Party Services & Payment Processing</h2>
      <p>
        I may use third-party service providers to help me operate the business and the Site or administer activities on my behalf.
      </p>
      <p>
        <strong>Stripe:</strong> I use Stripe for payment, analytics, and other business services. Stripe collects identifying information about the devices that connect to its services. 
        Stripe uses this information to operate and improve the services it provides to me, including for fraud detection. 
        You can learn more about Stripe and read its privacy policy at <a href="https://stripe.com/privacy" target="_blank">https://stripe.com/privacy</a>.
      </p>
  
      <h3>Google Drive file delivery</h3>
      <p>When you connect Google Drive, Vizu stores your Google account email and identifier, encrypted authorization tokens, and identifiers for product folders and files created through Vizu. This connection is used to deliver the product files you select. Vizu requests access only to files created through this integration; it does not browse your other Drive files.</p>
      <p>If you choose Google Drive delivery, Vizu makes that product folder readable by anyone with its link and includes the links in a PDF sent to Etsy. Keep the files and sharing permissions in place to maintain buyer access. Disconnecting Google Drive clears the saved authorization tokens in Vizu but does not delete delivered files. You can revoke Vizu access in your Google account settings and manage or remove delivered files in Google Drive. Google Drive connection data is not used for advertising or AI model training.</p>

      <h2>7. Data Security</h2>
      <p>
        I have put in place appropriate security measures to prevent your personal data from being accidentally lost, used or accessed in an unauthorized way, altered or disclosed. 
        In addition, I limit access to your personal data to those contractors and third parties who have a business need to know.
      </p>
  
      <h2>8. Your Legal Rights (GDPR/CCPA)</h2>
      <p>Under certain circumstances, you have rights under data protection laws in relation to your personal data, including the right to:</p>
      <ul>
        <li>Request access to your personal data.</li>
        <li>Request correction of your personal data.</li>
        <li>Request erasure of your personal data.</li>
        <li>Object to processing of your personal data.</li>
        <li>Request restriction of processing your personal data.</li>
        <li>Request transfer of your personal data.</li>
        <li>Right to withdraw consent.</li>
      </ul>
      <p>If you wish to exercise any of the rights set out above, please contact me at vizu@vizu.ink.</p>
      
      <h2>9. International Transfers</h2>
      <p>
        I may transfer, store, and process your information in countries other than your own. 
        Whenever I transfer your personal data out of the EEA, I ensure a similar degree of protection is afforded to it by ensuring at least one of the approved safeguards is implemented.
      </p>
    `

  container.appendChild(content)
  return container
}
