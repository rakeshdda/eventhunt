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
// --------

const eventType = document.getElementById("event_type");
const eventForm = document.getElementById("eventForm");
const totalSeatsInput = document.getElementById("total_seats");

const capacityContainer = document.getElementById("capacity-container");
const formMessage = document.getElementById("formMessage");
const posterInput = document.getElementById("poster");
const createEventBtn = document.getElementById("createEventBtn");

const urlParams = new URLSearchParams(window.location.search);
const eventId = urlParams.get("id");
const isEditMode = Boolean(eventId);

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

// -------
let existingImageUrl = null;

if (isEditMode) {
  document.getElementById("formTitle").textContent = "Edit Event";
  document.getElementById("formSubtitle").textContent =
    "Update your event information";

  createEventBtn.textContent = "Update Event";
}

eventType.addEventListener("change", function () {
  const isSeated = eventType.value === "seated";

  capacityContainer.hidden = !isSeated;
  totalSeatsInput.required = isSeated;

  if (!isSeated) {
    totalSeatsInput.value = "";
  }
});

function showMessage(message, isSuccess) {
  formMessage.textContent = message;
  formMessage.style.color = isSuccess ? "#15803d" : "#dc2626";
}

async function loadEventForEdit() {
  const response = await fetch("/events/" + eventId, {
    credentials: "same-origin",
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Unable to load event");
  }

  const event = data.event || data;

  document.getElementById("title").value = event.title || "";
  document.getElementById("description").value = event.description || "";
  document.getElementById("category").value = event.category || "";
  document.getElementById("event_date").value = String(event.event_date).slice(
    0,
    10,
  );
  document.getElementById("event_time").value = event.event_time
    ? String(event.event_time).slice(0, 5)
    : "";
  document.getElementById("city").value = event.city || "";
  document.getElementById("venue").value = event.venue || "";
  document.getElementById("price").value = event.price;

  eventType.value = event.has_seat ? "seated" : "general";
  eventType.dispatchEvent(new Event("change"));

  if (event.has_seat) {
    totalSeatsInput.value = event.total_seats || "";
  }

  existingImageUrl = event.image_url || null;
}

if (isEditMode) {
  loadEventForEdit().catch(function (error) {
    console.error("Error loading event:", error);
    showMessage(error.message, false);
  });
}

async function uploadPoster() {
  const poster = posterInput.files[0];

  if (!poster) {
    return null;
  }

  const formData = new FormData();
  formData.append("poster", poster);

  const response = await fetch("/upload", {
    method: "POST",
    body: formData,
    credentials: "same-origin",
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.message || "Poster upload failed");
  }
  return data.image_url;
}

let redirectAfterLogin = null;

eventForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  try {
    const response = await fetch("auth/me", {
      credentials: "same-origin",
    });

    if (response.ok) {
      createEventBtn.disabled = true;
      createEventBtn.textContent = "Creating event...";

      try {
        const selectedType = eventType.value;
        const isSeated = selectedType === "seated";

        const eventDate = document.getElementById("event_date").value;

        if (
          new Date(eventDate + "T00:00:00") <=
          new Date(
            new Date().getFullYear(),
            new Date().getMonth(),
            new Date().getDate(),
          )
        ) {
          throw new Error("Please select a future event date");
        }

        const price = Number(document.getElementById("price").value);

        if (!Number.isFinite(price) || price < 0) {
          throw new Error("Please enter a valid ticket price");
        }

        const totalSeats = isSeated ? Number(totalSeatsInput.value) : null;

        if (
          isSeated &&
          (!Number.isSafeInteger(totalSeats) || totalSeats <= 0)
        ) {
          throw new Error("Please enter a valid total seat capacity");
        }

        showMessage("Uploading poster...", true);

        const imageUrl = await uploadPoster();

        const eventData = {
          title: document.getElementById("title").value.trim(),
          description: document.getElementById("description").value.trim(),
          category: document.getElementById("category").value,
          event_date: eventDate,
          event_time: document.getElementById("event_time").value,
          price: price,
          city: document.getElementById("city").value.trim(),
          venue: document.getElementById("venue").value.trim(),
          image_url: imageUrl,
          has_seat: isSeated,
          total_seats: totalSeats,
        };

        showMessage("Creating your event...", true);

        const response = await fetch(
          isEditMode ? "/events/" + eventId : "/events",

          {
            method: isEditMode ? "PATCH" : "POST",
            headers: {
              "Content-Type": "application/json",
            },
            credentials: "same-origin",
            body: JSON.stringify(eventData),
          },
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Unable to create event");
        }

        showMessage("Event created successfully!", true);

        eventForm.reset();
        capacityContainer.hidden = true;
        totalSeatsInput.required = false;

        setTimeout(function () {
          window.location.href = "/my-events.html";
        }, 1200);
      } catch (error) {
        console.error("Event creation error:", error);
        showMessage(error.message, false);
      } finally {
        createEventBtn.disabled = false;
        createEventBtn.textContent = "Create Event";
      }
    }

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

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});
