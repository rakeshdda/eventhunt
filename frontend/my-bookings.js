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

let allBookings = [];

let currentTab = "upcoming";

const bookingList = document.getElementById("bookings-list");
const tabButtons = document.querySelectorAll(".tab-btn");

function escapeHTML(value) {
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

function formatDate(dateValue) {
  const date = new Date(dateValue);

  if (isNaN(date.getTime())) {
    return "Date unavailable";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Kolkata",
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

function formatAmount(amount) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

let toastTimer;

function showToast(message, type = "success") {
  let toast = document.getElementById("toast");

  if (!toast) {
    toast = document.createElement("div");
    toast.id = "toast";
    toast.className = "toast";

    document.body.appendChild(toast);
  }

  clearTimeout(toastTimer);

  toast.className = `toast ${type}`;
  toast.innerHTML = `
        <span class ="material-symbols-outlined">
            ${type === "success" ? "check_circle" : type === "error" ? "error" : "schedule"}
        </span>
        <span class="toast-message">${escapeHTML(message)}</span>
        `;

  requestAnimationFrame(function () {
    toast.classList.add("show");
  });

  toastTimer = setTimeout(function () {
    toast.classList.remove("show");
  }, 3500);
}

async function fetchMyBookings() {
  try {
    const response = await fetch("/seats/bookings/my", {
      credentials: "same-origin",
    });

    if (response.status === 401) {
      window.location.href = "/";
      return;
    }

    if (!response.ok) {
      throw new Error("Failed to fetch bookings");
    }

    const data = await response.json();

    allBookings = data.bookings;

    filterBookings();
  } catch (error) {
    console.error("Error loading bookings:", error);

    bookingList.innerHTML = `<p class="error-state">
            Unable to load your bookings.Please try again.
        </p>`;
  }
}

function filterBookings() {
  const upcoming = [];
  const cancelled = [];
  const completed = [];

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  allBookings.forEach(function (booking) {
    const eventDate = new Date(booking.event_date);
    eventDate.setHours(0, 0, 0, 0);

    if (
      booking.booking_status === "cancelled" ||
      booking.booking_status === "expired" ||
      booking.refund_status === "pending" ||
      booking.refund_status === "succeeded"
    ) {
      cancelled.push(booking);
    } else if (booking.booking_status === "confirmed" && eventDate >= today) {
      upcoming.push(booking);
    } else if (booking.booking_status === "confirmed" && eventDate < today) {
      completed.push(booking);
    }
  });

  if (currentTab === "upcoming") {
    renderBookings(upcoming);
  } else if (currentTab === "cancelled") {
    renderBookings(cancelled);
  } else {
    renderBookings(completed);
  }
}

tabButtons.forEach(function (button) {
  button.addEventListener("click", function () {
    tabButtons.forEach(function (tab) {
      tab.classList.remove("active");
    });

    button.classList.add("active");

    currentTab = button.dataset.tab;

    filterBookings();
  });
});

function getBookingStatus(booking) {
  if (booking.refund_status === "pending") {
    return {
      label: "Refund Processing",
      className: "processing",
    };
  }

  if (booking.refund_status === "succeeded") {
    return {
      label: "Refunded",
      className: "refunded",
    };
  }

  if (booking.booking_status === "cancelled") {
    return {
      label: "Cancelled",
      className: "cancelled",
    };
  }

  if (booking.booking_status === "expired") {
    return {
      label: "Expired",
      className: "expired",
    };
  }

  if (booking.booking_status === "confirmed") {
    const eventDate = new Date(booking.event_date + "T00:00:00");
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (eventDate < today) {
      return {
        label: "Completed",
        className: "confirmed",
      };
    }
    return {
      label: "Confirmed",
      className: "confirmed",
    };
  }

  return {
    label: booking.booking_status,
    className: "default",
  };
}

function getBookingAction(booking) {
  const eventDate = new Date(booking.event_date + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (eventDate < today) {
    return "";
  }
  if (
    booking.refund_status === "pending" ||
    booking.refund_status === "succeeded"
  ) {
    return "";
  }

  if (booking.booking_status === "pending") {
    return `
            <button 
                class="booking-action cancel-action"
                data-action="cancel"
                data-booking-id="${escapeHTML(booking.booking_id)}">
                Cancel Booking
                </button>
                `;
  }

  if (
    booking.booking_status === "confirmed" &&
    booking.payment_status === "succeeded" &&
    booking.payment_id
  ) {
    return `
            <button 
                class="booking-action refund-action"
                data-action="refund"
                data-booking-id="${escapeHTML(booking.booking_id)}"
                data-payment-id="${escapeHTML(booking.payment_id)}"
                >Request Refund</button>
                `;
  }
  return "";
}

function renderBookings(bookings) {
  if (bookings.length === 0) {
    bookingList.innerHTML = `
        <p class="empty-state">
            No bookings found in this section. 
        </p>`;

    return;
  }

  bookingList.innerHTML = bookings
    .map(function (booking) {
      const status = getBookingStatus(booking);

      const imageUrl = booking.image_url || "images/hero-event.jpg";

      const venue = [booking.venue, booking.city].filter(Boolean).join(", ");

      const eventDate = formatDate(booking.event_date);
      const eventTime = formatTime(booking.event_time);

      const bookingId = escapeHTML(booking.booking_id);
      const eventTitle = escapeHTML(booking.event_title);
      const seat = escapeHTML(booking.seat_id || "General Admission");

      return `
        <article class="booking-item">
            <div class="booking-top">

                <img
                    src="${escapeHTML(imageUrl)}"
                    alt="${eventTitle}"
                    class="booking-poster"
                >

                <div class="booking-details">
                    <h3>${eventTitle}</h3>
                    <p class="event-date">
                        <span class="material-symbols-outlined">calendar_month</span>
                        ${escapeHTML(eventDate)}
                    </p>

                    <p class="event-time">
                        <span class="material-symbols-outlined">schedule</span>
                        ${escapeHTML(eventTime)}
                    </p>

                    <p class="event-venue">
                        <span class="material-symbols-outlined">location_on</span>
                        ${escapeHTML(venue || "Venue unavailable")}
                    </p>
                </div>
            </div>

            <div class="booking-divider"></div>

            <div class="booking-bottom">
                
                <div class="booking-info">

                    <div class="booking-info-row">

                        <div class="booking-reference">
                            <span class="info-label">BOOKING ID</span>
                            <span class="info-value">#${bookingId}</span>
                        </div>

                        <div class="booking-status">
                            <span class="info-label">STATUS</span>
                            <span class="status-badge ${status.className}">
                                ${escapeHTML(status.label)}
                            </span>
                        </div>
                    </div>

                    <div class="booking-info-row">

                        <div class="booking-seat">
                            <span class="info-label">SEAT</span>
                            <span class="info-value">${seat}</span>
                        </div>
                        <div class="booking-price">
                            <span class="info-label">AMOUNT</span>
                            <span class="info-value">
                                ${escapeHTML(formatAmount(booking.unit_price))}
                            </span>
                        </div>
                    </div>
                </div>

                <div class="booking-actions">
                    ${getBookingAction(booking)}
                </div>
            </div>
        </article>
        `;
    })
    .join("");
}

bookingList.addEventListener("click", async function (event) {
  const button = event.target.closest(".booking-action");

  if (!button) {
    return;
  }

  const action = button.dataset.action;
  const bookingId = button.dataset.bookingId;

  if (action === "cancel") {
    const confirmed = window.confirm(
      "Are you sure you want to cancel this booking?",
    );

    if (!confirmed) {
      return;
    }

    button.disabled = true;
    button.textContent = "Cancelling...";

    try {
      const response = await fetch(`/bookings/${bookingId}/cancel`, {
        method: "POST",
        credentials: "same-origin",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Unable to cancel booking");
      }

      await fetchMyBookings();
    } catch (error) {
      showToast(error.message, "error");
      button.disabled = false;
      button.textContent = "Cancel Booking";
    }
  }

  if (action === "refund") {
    const confirmed = window.confirm(
      "Are you sure you want to request a refund for this booking?",
    );

    if (!confirmed) {
      return;
    }

    button.disabled = true;
    button.textContent = "Processing...";

    try {
      const response = await fetch(
        `/payments/${button.dataset.paymentId}/refunds`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-type": "application/json",
            "Idempotency-Key": crypto.randomUUID(),
          },
          body: JSON.stringify({
            booking_id: Number(bookingId),
          }),
        },
      );

      const data = await response.json();

      if (!response.ok && response.status !== 202) {
        throw new Error(data.message || "Unable to request refund");
      }

      await fetchMyBookings();

      if (response.status === 202 || data.status === "pending") {
        showToast("Your refund is being processed.", "warning");
      } else if (data.status === "succeeded") {
        showToast(
          "Refund successful! Your money has been refunded.",
          "success",
        );
      } else {
        showToast("Refund request submitted successfully.", "success");
      }
    } catch (error) {
      showToast(error.message, "error");
      button.disabled = false;
      button.textContent = "Request Refund";
    }
  }
});

checkAuthStatus();

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});

fetchMyBookings();
