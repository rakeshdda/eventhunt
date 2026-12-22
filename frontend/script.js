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

const cityDropdownBtn = document.getElementById("cityDropdownBtn");
const cityDropdownMenu = document.getElementById("cityDropdownMenu");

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

      if (redirectAfterLogin) {
        window.location.href = redirectAfterLogin;
        redirectAfterLogin = null;
      }
    } else {
      authMessage.textContent = data.message;
      authMessage.style.color = "green";

      if (data.message === "Demo login successful") {
        loginButton.textContent = "Logout";

        authOverlay.style.display = "none";

        authForm.reset();

        passwordGroup.hidden = false;
        otpGroup.hidden = true;
        otpInput.required = false;

        authSubmit.textContent = "Login";

        if (redirectAfterLogin) {
          window.location.href = redirectAfterLogin;
          redirectAfterLogin = null;
        }
      } else {
        passwordGroup.hidden = true;
        otpGroup.hidden = false;
        otpInput.required = true;
        authSubmit.textContent = "Verify OTP";
      }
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
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, function (char) {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}
async function loadEvents(url = "/events") {
  try {
    const response = await fetch(url);
    const events = await response.json();

    const eventGrid = document.getElementById("event-grid");
    const eventCount = document.getElementById("event-count");

    eventGrid.innerHTML = "";

    events.forEach(function (event) {
      const card = document.createElement("div");
      card.className = "event-card";

      card.style.cursor = "pointer";

      card.addEventListener("click", function () {
        window.location.href = "/event-details.html?id=" + event.id;
      });

      card.innerHTML = `
       <div class="event-image">
          <img 
             src="${esc(event.image_url) || "images/hero-event.jpg"}"
             alt ="${esc(event.title)}"
             >
       </div>

       <div class="event-info">
          <span class="event-category">${esc(event.category)}</span>
          <h3>${esc(event.title)}</h3>
          <p>${esc(event.city)}</p>
          <p>${esc(event.event_date)}</p>
          <strong>₹${esc(event.price)}</strong>
       </div>`;
      eventGrid.appendChild(card);
    });
    eventCount.textContent = `${events.length} events available`;
  } catch (error) {
    console.error("Error loading event:", error);
  }
}

loadEvents();

document
  .getElementById("my-bookings")
  .addEventListener("click", async function (event) {
    event.preventDefault();

    try {
      const response = await fetch("auth/me", {
        credentials: "same-origin",
      });

      if (response.ok) {
        window.location.href = "/my-bookings.html";
        return;
      }

      redirectAfterLogin = "/my-bookings.html";

      showLogin();

      authForm.reset();

      passwordGroup.hidden = false;
      passwordInput.required = true;

      otpGroup.hidden = true;
      otpInput.required = false;

      authSubmit.textContent = "Login";
      authMessage.textContent = "";

      authOverlay.style.display = "flex";
    } catch (error) {
      console.error("Authentication check failed:", error);
    }
  });

document
  .getElementById("my-events")
  .addEventListener("click", async function (event) {
    event.preventDefault();

    try {
      const response = await fetch("auth/me", {
        credentials: "same-origin",
      });

      if (response.ok) {
        window.location.href = "/my-events.html";
        return;
      }

      redirectAfterLogin = "/my-events.html";

      showLogin();

      authForm.reset();

      passwordGroup.hidden = false;
      passwordInput.required = true;

      otpGroup.hidden = true;
      otpInput.required = false;

      authSubmit.textContent = "Login";
      authMessage.textContent = "";

      authOverlay.style.display = "flex";
    } catch (error) {
      console.error("Authentication check failed:", error);
    }
  });

let selectedCity = "";
const cityOptions = cityDropdownMenu.querySelectorAll("button");
const selectedCityLabel = document.getElementById("selectedCityLabel");

cityDropdownBtn.addEventListener("click", function () {
  cityDropdownMenu.classList.toggle("show");
  cityDropdownBtn.classList.toggle("active");
});

cityOptions.forEach(function (button) {
  button.addEventListener("click", async function () {
    selectedCity = button.dataset.city;

    if (selectedCity === "all") {
      selectedCity = "";
      selectedCityLabel.textContent = "Cities";
      await loadEvents("/events");
    } else {
      selectedCityLabel.textContent = selectedCity;
      await loadEvents("/events?city=" + encodeURIComponent(selectedCity));
    }

    cityDropdownMenu.classList.remove("show");
    cityDropdownBtn.classList.remove("active");

    document.getElementById("events-section").scrollIntoView({
      behavior: "smooth",
    });
  });
});

document.addEventListener("click", function (event) {
  if (
    !cityDropdownBtn.contains(event.target) &&
    !cityDropdownMenu.contains(event.target)
  ) {
    cityDropdownMenu.classList.remove("show");
    cityDropdownBtn.classList.remove("active");
  }
});

const eventSearchBtn = document.getElementById("eventSearchBtn");

eventSearchBtn.addEventListener("click", async function () {
  const searchInput = document.getElementById("eventSearchInput").value.trim();

  const params = new URLSearchParams();

  if (selectedCity) {
    params.set("city", selectedCity);
  }

  if (searchInput) {
    params.set("search", searchInput);
  }

  const url = params.toString() ? "/events?" + params.toString() : "/events";

  await loadEvents(url);

  document.getElementById("events-section").scrollIntoView({
    behavior: "smooth",
  });
});

checkAuthStatus();

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});
