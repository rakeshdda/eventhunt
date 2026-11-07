const authOverlay = document.getElementById("authOverlay");

const loginButton = document.querySelector(".login-btn");
const closeButton = document.getElementById("closeAuth");

const nameInput = document.getElementById("name");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");

const authForm = document.getElementById("authForm");
const authMessage = document.getElementById("authMessage");

const loginTab = document.getElementById("loginTab");
const signupTab = document.getElementById("signupTab");
const switchToSignup = document.getElementById("switchToSignup");

const nameGroup = document.getElementById("nameGroup");
const authTitle = document.getElementById("authTitle");
const authSubtitle = document.getElementById("authSubtitle");
const authSubmit = document.getElementById("authSubmit");
const authSwitch = document.getElementById("authSwitch");

const passwordGroup = document.getElementById("passwordGroup");
const otpGroup = document.getElementById("otpGroup");
const otpInput = document.getElementById("otp");

loginButton.addEventListener("click", async function (event) {
  event.preventDefault();

  if (loginButton.textContent === "Logout") {
    try {
      const response = await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (response.ok) {
        loginButton.textContent = "Login";

        showLogin();

        passwordGroup.hidden = false;
        otpGroup.hidden = true;

        otpInput.required = false;
        otpInput.value = "";
        passwordInput.value = "";

        authSubmit.textContent = "Login";
        authMessage.textContent = "";

        authOverlay.style.display = "none";
      }
    } catch (error) {
      console.log("Logout failed:", error);
    }
  } else {
    authOverlay.style.display = "flex";
  }
});

closeButton.addEventListener("click", function () {
  authOverlay.style.display = "none";
});

authOverlay.addEventListener("click", function (event) {
  if (event.target === authOverlay) {
    authOverlay.style.display = "none";
  }
});

function showSignup() {
  nameGroup.hidden = false;
  nameGroup.querySelector("input").required = true;

  loginTab.classList.remove("active");
  signupTab.classList.add("active");

  authTitle.textContent = "Create an account";
  authSubtitle.textContent = "Join EventHunt today";
  authSubmit.textContent = "Sign Up";

  authSwitch.innerHTML =
    'Already have an account? <a href="#" id="switchToLogin">Login</a>';

  document
    .getElementById("switchToLogin")
    .addEventListener("click", function (event) {
      event.preventDefault();
      showLogin();
    });
}

function showLogin() {
  nameGroup.hidden = true;
  nameGroup.querySelector("input").required = false;

  signupTab.classList.remove("active");
  loginTab.classList.add("active");

  authTitle.textContent = "Welcome back";
  authSubtitle.textContent = "Login to continue to EventHunt";
  authSubmit.textContent = "Login";

  authSwitch.innerHTML =
    'Don\'t have an account? <a href="#" id="switchToSignup">Sign up</a>';

  document
    .getElementById("switchToSignup")
    .addEventListener("click", function (event) {
      event.preventDefault();
      showSignup();
    });
}

loginTab.addEventListener("click", showLogin);
signupTab.addEventListener("click", showSignup);
switchToSignup.addEventListener("click", function (event) {
  event.preventDefault();
  showSignup();
});

togglePassword.addEventListener("click", function () {
  if (passwordInput.type === "password") {
    passwordInput.type = "text";
    togglePassword.textContent = "Hide";
  } else {
    passwordInput.type = "password";
    togglePassword.textContent = "show";
  }
});

authForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  const isSignup = authSubmit.textContent.trim() === "Sign Up";
  const isVerifyOTP = authSubmit.textContent.trim() === "Verify OTP";

  const name = nameInput.value.trim();
  const email = emailInput.value.trim();
  const password = passwordInput.value;

  let endpoint;
  let body;

  console.log("isSignup:", isSignup);
  console.log("isVerifyOTP:", isVerifyOTP);
  console.log("OTP:", otpInput.value);

  if (isSignup) {
    endpoint = "/auth/signup";
    body = {
      name: name,
      email: email,
      password: password,
    };
  } else if (isVerifyOTP) {
    endpoint = "/auth/verify-login-otp";
    body = {
      email: email,
      otp: otpInput.value.trim(),
    };
  } else {
    endpoint = "/auth/login";
    body = {
      email: email,
      password: password,
    };
  }
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const data = await response.json();

    if (!response.ok) {
      authMessage.textContent = data.message;
      authMessage.style.color = "red";
      return;
    }

    if (isSignup) {
      authMessage.textContent = data.message;
      authMessage.style.color = "green";
      authForm.reset();
    } else if (isVerifyOTP) {
      authMessage.textContent = data.message;
      authMessage.style.color = "green";
      loginButton.textContent = "Logout";

      authOverlay.style.display = "none";
    } else {
      authMessage.textContent = data.message;
      authMessage.style.color = "green";

      passwordGroup.hidden = true;
      otpGroup.hidden = false;
      otpInput.required = true;
      authSubmit.textContent = "Verify OTP";
    }
  } catch (error) {
    console.log(error);
    authMessage.textContent = "Unable to connect to server";
    authMessage.style.color = "red";
  }
});

async function checkAuthStatus() {
  try {
    const response = await fetch("/auth/me", {
      method: "GET",
      credentials: "same-origin",
    });

    if (response.ok) {
      loginButton.textContent = "Logout";
    } else {
      loginButton.textContent = "Login";
    }
  } catch (error) {
    console.log("Auth check failed:", error);
    loginButton.textContent = "Login";
  }
}

checkAuthStatus();
