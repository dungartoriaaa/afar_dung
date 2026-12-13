// Copy buttons on commands, and remembering the language picked in the menu.
// Without this script the buttons stay hidden, commands can still be selected,
// and the menu's links work as links.
if (navigator.clipboard) {
  for (const button of document.querySelectorAll("button.copy")) {
    button.hidden = false;
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText(button.parentElement.querySelector("code").textContent);
      button.dataset.copied = "";
      button.querySelector("span").textContent = button.dataset.done;
      setTimeout(() => {
        delete button.dataset.copied;
        button.querySelector("span").textContent = button.dataset.label;
      }, 1600);
    });
  }
}
for (const link of document.querySelectorAll("#languages a")) {
  link.addEventListener("click", () => {
    try {
      localStorage.setItem("afar.site.language", link.hreflang);
    } catch {}
  });
}
