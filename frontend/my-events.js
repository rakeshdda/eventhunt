const loginButton = document.querySelector(".login-btn");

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

loginButton.addEventListener("click", async function (event) {
  event.preventDefault();

  if (loginButton.textContent.trim() === "Logout") {
    try {
      const response = await fetch("/auth/logout", {
        method: "POST",
        credentials: "same-origin",
      });

      if (response.ok) {
        window.location.href = "/";
      }
    } catch (error) {
      console.log("Logout failed:", error);
    }
  }
});

const eventsContainer = document.getElementById("eventsContainer");
const emptyState = document.getElementById("emptyState");

function formatEventDate(dateValue) {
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

function formatEventTime(timeValue) {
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

function createEventCard(event) {
  const card = document.createElement("article");
  card.className = "event-card";

  const poster = document.createElement("div");
  poster.className = "event-card-poster";

  if (event.image_url) {
    const image = document.createElement("img");
    image.src = event.image_url;
    image.alt = event.title + " poster";

    image.onerror = function () {
      poster.innerHTML = `<span class="material-symbols-outlined">event</span>`;
    };

    poster.appendChild(image);
  } else {
    poster.innerHTML = `<span class="material-symbols-outlined">event</span>`;
  }

  const content = document.createElement("div");
  content.className = "event-card-content";

  const eventDate = new Date(event.event_date + "T00:00:00");

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const isUpcoming = eventDate >= today;

  const status = document.createElement("span");
  status.className = isUpcoming ? "event-status upcoming" : "event-status past";
  status.textContent = isUpcoming ? "Upcoming" : "Past";

  const title = document.createElement("h2");
  title.textContent = event.title;

  const category = document.createElement("p");
  category.className = "event-category";
  category.textContent = event.category || "Other";

  const date = document.createElement("p");
  date.className = "event-card-meta";
  date.innerHTML = `
        <span class="material-symbols-outlined">calendar_month</span>
        <span>${formatEventDate(event.event_date)} · ${formatEventTime(event.event_time)}</span>`;

  const venue = document.createElement("p");
  venue.className = "event-card-meta";
  venue.innerHTML = `<span class="material-symbols-outlined">location_on</span>
                    <span>${event.venue},${event.city}</span>`;

  const price = document.createElement("p");
  price.className = "event-card-price";
  price.textContent = "₹" + Number(event.price).toFixed(2);

  const eventType = document.createElement("p");
  eventType.textContent = event.has_seat ? "Seated Event" : "General Admission";

  const actions = document.createElement("div");
  actions.className = "event-card-actions";

  const viewButton = document.createElement("a");
  viewButton.href = "/event-details.html?id=" + encodeURIComponent(event.id);
  viewButton.className = "event-action-btn view-btn";
  viewButton.textContent = "View Event";

  const editButton = document.createElement("a");
  editButton.href = "/post-event.html?id=" + encodeURIComponent(event.id);
  editButton.className = "event-action-btn edit-btn";
  editButton.textContent = "Edit";

  const cancelButton = document.createElement("button");
  cancelButton.type = "button";
  cancelButton.className = "event-action-btn cancel-btn";
  cancelButton.textContent = "Cancel";

  cancelButton.addEventListener("click", function () {
    alert("Do you want to cancel this event?");
  });

  actions.appendChild(viewButton);
  actions.appendChild(editButton);

  if (isUpcoming) {
    actions.appendChild(cancelButton);
  }

  content.appendChild(status);
  content.appendChild(title);
  content.appendChild(category);
  content.appendChild(date);
  content.appendChild(venue);
  content.appendChild(price);
  content.appendChild(eventType);
  content.appendChild(actions);

  card.appendChild(poster);
  card.appendChild(content);

  return card;
}

async function loadMyEvents() {
  try {
    const response = await fetch("/events/mine", {
      method: "GET",
      credentials: "same-origin",
    });

    if (response.status === 401 || response.status === 403) {
      eventsContainer.textContent = "Please log in to view your events.";
      return;
    }

    if (!response.ok) {
      throw new Error("Unable to load your events");
    }

    const events = await response.json();

    eventsContainer.innerHTML = "";

    if (!Array.isArray(events)) {
      throw new Error("Invalid events response");
    }

    if (events.length === 0) {
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;

    events.forEach(function (event) {
      const card = createEventCard(event);
      eventsContainer.appendChild(card);
    });
  } catch (error) {
    console.error("Error loading my events:", error);
    eventsContainer.textContent =
      "Unable to load your events.Please refresh the page.";
  }
}
loadMyEvents();

checkAuthStatus();

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});
