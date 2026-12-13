const params = new URLSearchParams(window.location.search);

const eventId = params.get("id");

let ticketPrice = 0;
let selectedSeats = [];
let timerInterval = null;
const seatDeadlines = new Map();

let pendingSeats = new Set();

const loginButton = document.querySelector(".login-btn");

async function checkAuthStatus() {
  try {
    const response = await fetch("/auth/me");

    if (response.ok) {
      loginButton.textContent = "Logout";
    } else {
      loginButton.textContent = "Login";
    }
  } catch (error) {
    console.error("Auth check failed:", error);
    loginButton.textContent = "Login";
  }
}

loginButton.addEventListener("click", async function (event) {
  event.preventDefault();

  if (loginButton.textContent === "Logout") {
    try {
      const response = await fetch("/auth/logout", {
        method: "POST",
      });

      if (response.ok) {
        window.location.href = "/";
      }
    } catch (error) {
      console.log("Logout failed:", error);
    }
  } else {
    window.location.href = "/";
  }
});

async function loadEventDetails() {
  try {
    const response = await fetch(`/events/${eventId}`);

    if (!response.ok) {
      throw new Error("Failed to fetch event details");
    }

    const data = await response.json();

    document.getElementById("event-title").textContent = data.title;
    document.getElementById("event-details").textContent =
      `${data.category} | ${data.city} | ${data.venue}`;
    document.getElementById("ticket-price").textContent =
      `Ticket price: ₹${data.price}`;

    ticketPrice = Number(data.price);
  } catch (error) {
    console.error(error);
  }
}
loadEventDetails();

async function loadSeats() {
  try {
    const response = await fetch(`/seats/events/${eventId}/seats`);

    if (!response.ok) {
      throw new Error("Failed to fetch seats");
    }

    const data = await response.json();

    await recoverSelectedSeats(data.seats);

    renderSeats(data.seats);
  } catch (error) {
    console.error(error);
  }
}
loadSeats();

function renderSeats(seats) {
  document.getElementById("seat-grid").innerHTML = "";

  seats.forEach(function (seat) {
    const button = document.createElement("button");

    button.textContent = seat.seat_id;
    button.classList.add("seat", seat.status);

    if (seat.status === "available" || seat.status === "selected") {
      button.addEventListener("click", function () {
        if (button.classList.contains("selected")) {
          unlockSeat(seat.seat_id);
        } else {
          lockSeat(seat.seat_id);
        }
      });
    }

    if (seat.status === "locked" || seat.status === "confirmed") {
      button.disabled = true;
    }

    document.getElementById("seat-grid").appendChild(button);
  });
}

async function lockSeat(seatId) {
  if (pendingSeats.has(String(seatId))) {
    return;
  }

  const button = Array.from(document.querySelectorAll("#seat-grid .seat")).find(
    function (seat) {
      return seat.textContent === String(seatId);
    },
  );

  if (!button || button.disabled) {
    return;
  }

  pendingSeats.add(String(seatId));

  button.classList.remove("available");
  button.classList.add("selected");

  try {
    const response = await fetch(
      `/seats/events/${eventId}/seats/${seatId}/lock`,
      { method: "POST" },
    );

    const data = await response.json();

    if (!response.ok) {
      button.classList.remove("selected");
      button.classList.add("available");

      alert(data.message);
      return;
    }

    selectedSeats.push(Number(seatId));

    seatDeadlines.set(Number(seatId), Date.now() + data.expiresIn * 1000);

    updateBookingSummary();
    startSeatTimer();
  } catch (error) {
    button.classList.remove("selected");
    button.classList.add("available");

    console.error("Error locking seat:", error);
  } finally {
    pendingSeats.delete(String(seatId));
  }
}

async function unlockSeat(seatId) {
  if (pendingSeats.has(String(seatId))) {
    return;
  }
  pendingSeats.add(String(seatId));

  const button = Array.from(document.querySelectorAll("#seat-grid .seat")).find(
    function (seat) {
      return seat.textContent === String(seatId);
    },
  );

  if (!button) {
    pendingSeats.delete(String(seatId));
    return;
  }
  button.disabled = true;

  try {
    const response = await fetch(
      `/seats/events/${eventId}/seats/${seatId}/lock`,
      { method: "DELETE" },
    );

    const data = await response.json();

    if (!response.ok) {
      button.disabled = false;
      alert(data.message);
      return;
    }

    selectedSeats = selectedSeats.filter(function (id) {
      return id !== Number(seatId);
    });

    seatDeadlines.delete(Number(seatId));

    button.classList.remove("selected");
    button.classList.add("available");
    button.disabled = false;

    updateBookingSummary();

    if (selectedSeats.length === 0) {
      stopSeatTimer();
    }
  } catch (error) {
    button.disabled = false;
    console.error("Error deleting seat:", error);
  } finally {
    pendingSeats.delete(String(seatId));
    button.disabled = false;
  }
}

function updateBookingSummary() {
  document.getElementById("selected-seats").textContent =
    selectedSeats.length > 0 ? selectedSeats.join(", ") : "None";

  document.getElementById("total-price").textContent =
    selectedSeats.length * ticketPrice;

  document.getElementById("continue-btn").disabled = selectedSeats.length === 0;
}

function updateSeatTimer() {
  const now = Date.now();

  const expiredSeats = selectedSeats.filter(function (seatId) {
    return seatDeadlines.get(seatId) <= now;
  });

  if (expiredSeats.length > 0) {
    selectedSeats = selectedSeats.filter(function (seatId) {
      return !expiredSeats.includes(seatId);
    });

    expiredSeats.forEach(function (seatId) {
      seatDeadlines.delete(seatId);
    });

    updateBookingSummary();
    loadSeats();
  }

  if (selectedSeats.length === 0) {
    stopSeatTimer();
    return;
  }

  const remainingMs = Math.min(
    ...selectedSeats.map(function (seatId) {
      return seatDeadlines.get(seatId) - now;
    }),
  );

  const remainingTime = Math.max(0, Math.ceil(remainingMs / 1000));

  const minutes = Math.floor(remainingTime / 60);

  const seconds = remainingTime % 60;

  document.getElementById("seat-timer").hidden = false;

  document.getElementById("timer").textContent =
    `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function startSeatTimer() {
  if (timerInterval !== null) {
    return;
  }

  updateSeatTimer();

  timerInterval = setInterval(function () {
    updateSeatTimer();
  }, 1000);
}

function stopSeatTimer() {
  clearInterval(timerInterval);
  timerInterval = null;

  document.getElementById("seat-timer").hidden = true;
}

async function recoverSelectedSeats(seats) {
  selectedSeats = [];
  seatDeadlines.clear();

  for (const seat of seats) {
    if (seat.status != "selected") {
      continue;
    }

    try {
      const response = await fetch(
        `/seats/events/${eventId}/seats/${seat.seat_id}/lock`,
      );

      if (!response.ok) {
        continue;
      }

      const data = await response.json();

      if (data.locked && data.expiresIn > 0) {
        const seatId = Number(seat.seat_id);
        selectedSeats.push(seatId);

        seatDeadlines.set(seatId, Date.now() + data.expiresIn * 1000);
      }
    } catch (error) {
      console.error("Failed to recover seat:", error);
    }
  }
  updateBookingSummary();

  if (selectedSeats.length > 0) {
    startSeatTimer();
  } else {
    stopSeatTimer();
  }
}

checkAuthStatus();

window.addEventListener("pageshow", function (event) {
  if (event.persisted) {
    checkAuthStatus();
  }
});

let checkoutInProgress = false;

document
  .getElementById("continue-btn")
  .addEventListener("click", async function () {
    if (checkoutInProgress || selectedSeats.length === 0) {
      return;
    }

    checkoutInProgress = true;

    const continueBtn = document.getElementById("continue-btn");

    continueBtn.disabled = true;
    continueBtn.textContent = "creating bookings...";

    try {
      const response = await fetch(`/seats/events/${eventId}/checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          seatIds: selectedSeats.map(function (seatId) {
            return String(seatId);
          }),
        }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Checkout failed");
      }

      sessionStorage.setItem(
        "eventhuntCheckout",
        JSON.stringify({
          eventId: eventId,
          order: data.order,
          bookings: data.bookings,
        }),
      );

      window.location.href = `/checkout.html?orderId=${data.order.id}`;
    } catch (error) {
      alert(error.message);
      checkoutInProgress = false;
      continueBtn.disabled = selectedSeats.length === 0;
      continueBtn.textContent = "Continue";
    }
  });
