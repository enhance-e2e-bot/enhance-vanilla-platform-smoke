self.onmessage = (event) => {
  self.postMessage(`${event.data.label} from module worker`);
};

