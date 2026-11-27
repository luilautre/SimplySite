export default (req, res) => {
  res.status(404).json({ error: 'User route not found', path: new URL(req.url, 'http://localhost').pathname });
};
