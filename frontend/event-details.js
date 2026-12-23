const urlParams = new URLSearchParams(window.location.search);
const eventId = urlParams.get("id");

let eventData = null;

function formatDate(dateValue) {
  if (!dateValue) {
    return "Date unavailable";
  }

  const parts = dateValue.split("-");

  if (parts.length !== 3) {
    return "Date unavailable";
  }

  const date = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2]),
  );

  if (isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatTime(timeValue) {
  if (!timeValue) {
    return "Time unavailable";
  }

  const parts = timeValue.split(":");
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);

  if (
    parts.length < 2 ||
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return "Time unavailable";
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
}

async function loadEventDetails() {
  try {
    const response = await fetch("/events/" + eventId);

    if (!response.ok) {
      throw new Error("Failed to fetchevent details");
    }
    const event = await response.json();

    eventData = event;

    document.getElementById("event-title").textContent = event.title;

    document.getElementById("organizer-name").textContent = event.creator_name;
    document.getElementById("event-description").textContent =
      event.description;

    document.getElementById("event-category").textContent = event.category;
    document.getElementById("event-date").textContent =
      formatDate(event.event_date) + " · " + formatTime(event.event_time);

    document.getElementById("event-venue").textContent = event.venue;
    document.getElementById("event-city").textContent = event.city;

    document.getElementById("event-price").textContent = event.price;

    const posterImage = document.getElementById("event-poster-img");

    posterImage.onload = function () {
      document
        .querySelector(".event-poster")
        .style.setProperty("--poster-bg", `url("${posterImage.src}")`);
    };
    posterImage.src = event.image_url || "images/hero-event.jpg";
    posterImage.alt = event.title;

    if (event.has_seat && event.available_seats === null) {
      document.getElementById("seat-availability").textContent =
        "Seat capacity not configured";
    } else if (event.has_seat) {
      document.getElementById("seat-availability").textContent =
        event.available_seats + " seats available";
    } else {
      document.getElementById("seat-availability").style.display = "none";
    }
  } catch (error) {
    console.error("Error loading event:", error);
  }
}
loadEventDetails();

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

checkAuthStatus();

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

      if (pendingBooking) {
        pendingBooking = false;
        continueBooking();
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

const bookBtn = document.getElementById("book-btn");

let pendingBooking = false;

bookBtn.addEventListener("click", async function () {
  try {
    const response = await fetch(`/auth/me`);

    if (response.ok) {
      continueBooking();
    } else {
      pendingBooking = true;
      authOverlay.style.display = "flex";
      showLogin();
    }
  } catch (error) {
    console.error("Authentication check failed:", error);
  }
});

async function continueBooking() {
  if (eventData.has_seat) {
    window.location.href = "/seat.html?id=" + eventId;
    return;
  }

  try {
    const response = await fetch(`/seats/events/${eventId}/book`, {
      method: "POST",
      credentials: "same-origin",
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.message || "Unable to create booking");
    }

    sessionStorage.setItem(
      "eventhuntCheckout",
      JSON.stringify({
        eventId: eventId,
        order: data.order,
        bookings: [data.booking],
      }),
    );

    window.location.href = `/checkout.html?orderId=${data.order.id}`;
  } catch (error) {
    console.error("General Admission booking failed:", error);
    alert(error.message);
  }
}

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});
