const checkoutStorageKey = "eventhuntCheckout";

function getCheckoutData() {
  try {
    const storedData = sessionStorage.getItem(checkoutStorageKey);

    if (!storedData) {
      throw new Error("No checkout data found");
    }

    const parsedData = JSON.parse(storedData);

    if (
      !parsedData.eventId ||
      !parsedData.order ||
      !Array.isArray(parsedData.bookings) ||
      parsedData.bookings.length === 0
    ) {
      throw new Error("Invalid checkout data");
    }

    return parsedData;
  } catch (error) {
    console.error("Unable to load checkout data:", error);

    sessionStorage.removeItem(checkoutStorageKey);

    alert(
      "your checkout session could not be loaded. Please select your seats again.",
    );

    window.location.replace(`/`);

    return null;
  }
}

const checkoutData = getCheckoutData();

let paymentInProgress = false;
let cancellationInProgress = false;

function clearCheckoutData() {
  sessionStorage.removeItem(checkoutStorageKey);
}

const isGeneralAdmission = checkoutData
  ? checkoutData.bookings.every(function (booking) {
      return booking.seat_id === null;
    })
  : false;

if (checkoutData) {
  async function loadCheckoutDetails() {
    const order = checkoutData.order;
    const bookings = checkoutData.bookings;

    document.getElementById("order-id").textContent = order.id;

    document.getElementById("selected-seats").textContent = isGeneralAdmission
      ? "General Admission"
      : bookings
          .map(function (booking) {
            return booking.seat_id;
          })
          .join(", ");

    document.getElementById("ticket-price").textContent =
      `₹${bookings[0].unit_price}`;

    document.getElementById("total-amount").textContent = order.total_amount;

    try {
      const response = await fetch(`/events/${checkoutData.eventId}`);

      if (!response.ok) {
        throw new Error("Unable to load event details");
      }

      const event = await response.json();

      console.log("Event API response:", event);

      document.getElementById("event-title").textContent = event.title;
      document.getElementById("event-date").textContent = event.event_date;

      document.getElementById("event-location").textContent = event.venue;
    } catch (error) {
      console.error(error);
      document.getElementById("event-title").textContent =
        "Event details not available";
    }
  }
  loadCheckoutDetails();
}

if (checkoutData) {
  const countdownElement = document.getElementById("countdown");
  const holdStatus = document.getElementById("hold-status");
  const payButton = document.getElementById("pay-btn");

  const expiryTime = new Date(checkoutData.order.expires_at).getTime();

  if (Number.isNaN(expiryTime)) {
    clearCheckoutData();
    window.location.replace("/");
  }

  let countdownInterval = null;

  function updateCountdown() {
    const remainingTime = expiryTime - Date.now();

    if (remainingTime <= 0) {
      clearInterval(countdownInterval);

      countdownElement.textContent = "00:00";

      if (paymentInProgress) {
        holdStatus.textContent = "Payment is still processing.Please wait.";
        return;
      }
      holdStatus.textContent = "Your booking hold has expired.";
      payButton.disabled = true;

      clearCheckoutData();

      setTimeout(function () {
        if (isGeneralAdmission) {
          window.location.replace(
            `/event-details.html?id=${checkoutData.eventId}`,
          );
        } else {
          window.location.replace(`/seat.html?id=${checkoutData.eventId}`);
        }
      }, 2000);

      return;
    }

    const minutes = Math.floor(remainingTime / 60000);
    const seconds = Math.floor((remainingTime % 60000) / 1000);

    countdownElement.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  updateCountdown();

  countdownInterval = setInterval(updateCountdown, 1000);
}

async function cancelCheckoutOrder() {
  if (paymentInProgress || cancellationInProgress) {
    return;
  }

  cancellationInProgress = true;

  const bookingId = checkoutData.bookings[0].id;

  try {
    const response = await fetch(`/seats/bookings/${bookingId}/cancel`, {
      method: "POST",
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Cancelleation response:", error);
    } else {
      console.log("Checkout order cancelled", data);
    }
  } catch (error) {
    console.error("Failed to cancel checkout order:", error);
  } finally {
    clearCheckoutData();
    if (isGeneralAdmission) {
      window.location.replace(`/event-details.html?id=${checkoutData.eventId}`);
    } else {
      window.location.replace(`/seat.html?id=${checkoutData.eventId}`);
    }
  }
}

if (checkoutData) {
  history.pushState({ checkoutGuard: true }, "", window.location.href);

  window.addEventListener("popstate", function () {
    if (paymentInProgress || cancellationInProgress) {
      return;
    }

    history.pushState(
      {
        checkoutGuard: true,
      },
      "",
      window.location.href,
    );

    cancelCheckoutOrder();
  });
}

const paymentAttemptKey = `eventhuntPayment_${checkoutData.order.id}`;

function getPaymentIdempotencyKey() {
  let key = sessionStorage.getItem(paymentAttemptKey);

  if (!key) {
    key = crypto.randomUUID();
    sessionStorage.setItem(paymentAttemptKey, key);
  }
  return key;
}

if (checkoutData) {
  const payButton = document.getElementById("pay-btn");
  const holdStatus = document.getElementById("hold-status");

  payButton.addEventListener("click", async function () {
    if (paymentInProgress || cancellationInProgress) {
      return;
    }

    paymentInProgress = true;
    payButton.disabled = true;
    payButton.textContent = "Processing payment...";

    holdStatus.textContent = "Please wait while we process your payment.";

    try {
      const response = await fetch("/payments", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": getPaymentIdempotencyKey(),
        },
        body: JSON.stringify({
          order_id: checkoutData.order.id,
        }),
      });

      const data = await response.json();

      if (data.status === "succeeded") {
        sessionStorage.setItem(
          "eventhuntSuccessfulBooking",
          JSON.stringify({
            eventId: checkoutData.eventId,
            order: checkoutData.order,
            bookings: checkoutData.bookings,
            payment: data,
          }),
        );

        sessionStorage.removeItem(paymentAttemptKey);
        clearCheckoutData();

        window.location.href = `/booking-success.html?orderId=${checkoutData.order.id}`;

        return;
      }

      if (data.status === "failed") {
        sessionStorage.removeItem(paymentAttemptKey);

        paymentInProgress = false;
        payButton.disabled = false;
        payButton.textContent = "Retry Payment";

        const paymentStatus = document.getElementById("payment-status");

        paymentStatus.hidden = false;

        document.getElementById("payment-status-title").textContent =
          "Payment failed";

        holdStatus.textContent =
          data.message ||
          "Your payment could not be completed. Please try again.";

        return;
      }

      if (response.status === 409 && data.message === "Payment in progress") {
        const paymentStatus = document.getElementById("payment-status");

        paymentStatus.hidden = false;

        document.getElementById("payment-status-title").textContent =
          "Payment processing";

        holdStatus.textContent =
          "Your payment is still being processed. Please wait. Do not retry or close this page.";

        payButton.textContent = "Payment Processing...";

        return;
      }

      paymentInProgress = false;
      payButton.disabled = false;
      payButton.textContent = "Proceed to Payment";

      holdStatus.textContent = data.message || "Unable to process payment.";
    } catch (error) {
      console.error("Payment request failed:", error);

      paymentInProgress = false;
      payButton.disabled = false;
      payButton.textContent = "Retry Payment";

      holdStatus.textContent = "Network error. Please retry.";
    }
  });
}
