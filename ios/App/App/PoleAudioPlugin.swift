import Foundation
import UIKit
import AVFoundation
import MediaPlayer
import Capacitor

@objc(PoleAudioPlugin)
public class PoleAudioPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PoleAudioPlugin"
    public let jsName = "PoleAudio"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setQueue", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "play", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "seek", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "next", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "previous", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setVolume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setRepeat", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSleep", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise)
    ]
    private let player = AVPlayer()
    private var tracks: [[String: Any]] = []
    private var index = 0
    private var repeatMode = "off"
    private var timer: Any?
    private var statusObserver: NSKeyValueObservation?
    private var timeObserver: NSKeyValueObservation?
    private var notifications: [NSObjectProtocol] = []
    private var remoteTargets: [(MPRemoteCommand, Any)] = []
    private var sleepDate: Date?
    private var artwork: MPMediaItemArtwork?
    private var lastError: String?
    private var wasPlayingBeforeInterruption = false

    public override func load() {
        DispatchQueue.main.async { [weak self] in self?.configure() }
    }
    private func configure() {
        player.automaticallyWaitsToMinimizeStalling = true
        timer = player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 0.5, preferredTimescale: 600), queue: .main) { [weak self] _ in
            guard let self = self else { return }
            if let date = self.sleepDate, date <= Date() { self.player.pause(); self.sleepDate = nil }
            self.emit()
        }
        timeObserver = player.observe(\.timeControlStatus, options: [.new]) { [weak self] _, _ in DispatchQueue.main.async { self?.emit() } }
        notifications.append(NotificationCenter.default.addObserver(forName: .AVPlayerItemDidPlayToEndTime, object: nil, queue: .main) { [weak self] notification in
            guard let self = self, let item = notification.object as? AVPlayerItem, item === self.player.currentItem else { return }
            if self.repeatMode == "one" { self.player.seek(to: .zero); self.player.play() } else { self.advance() }
        })
        notifications.append(NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] notification in
            guard let self = self, let value = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: value) else { return }
            if type == .began { self.wasPlayingBeforeInterruption = self.player.rate > 0; self.player.pause() }
            else if self.wasPlayingBeforeInterruption, let options = notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt, AVAudioSession.InterruptionOptions(rawValue: options).contains(.shouldResume) { self.player.play() }
        })
        notifications.append(NotificationCenter.default.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] notification in
            if let reason = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt, reason == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue { self?.player.pause() }
        })
        let center = MPRemoteCommandCenter.shared()
        addRemote(center.playCommand) { [weak self] _ in self?.player.play(); return .success }
        addRemote(center.pauseCommand) { [weak self] _ in self?.player.pause(); return .success }
        addRemote(center.togglePlayPauseCommand) { [weak self] _ in guard let self = self else { return .commandFailed }; self.player.rate > 0 ? self.player.pause() : self.player.play(); return .success }
        addRemote(center.nextTrackCommand) { [weak self] _ in self?.advance(); return .success }
        addRemote(center.previousTrackCommand) { [weak self] _ in self?.goBack(); return .success }
        addRemote(center.changePlaybackPositionCommand) { [weak self] event in guard let event = event as? MPChangePlaybackPositionCommandEvent else { return .commandFailed }; self?.player.seek(to: CMTime(seconds: event.positionTime, preferredTimescale: 600)); return .success }
    }
    private func addRemote(_ command: MPRemoteCommand, handler: @escaping (MPRemoteCommandEvent) -> MPRemoteCommandHandlerStatus) {
        command.isEnabled = true
        let target = command.addTarget(handler: handler)
        remoteTargets.append((command, target))
    }
    private func finite(_ value: Double) -> Double { value.isFinite ? max(0, value) : 0 }
    private func state() -> [String: Any] {
        var value: [String: Any] = ["index": index, "position": finite(player.currentTime().seconds), "duration": finite(player.currentItem?.duration.seconds ?? 0), "playing": player.timeControlStatus == .playing]
        if let error = lastError { value["error"] = error }
        return value
    }
    private func emit() { notifyListeners("state", data: state()); updateNowPlaying() }
    private func updateNowPlaying() {
        guard tracks.indices.contains(index) else { return }
        let track = tracks[index]
        var info: [String: Any] = [MPMediaItemPropertyTitle: track["title"] as? String ?? "", MPMediaItemPropertyArtist: track["artist"] as? String ?? "", MPMediaItemPropertyPlaybackDuration: finite(player.currentItem?.duration.seconds ?? 0), MPNowPlayingInfoPropertyElapsedPlaybackTime: finite(player.currentTime().seconds), MPNowPlayingInfoPropertyPlaybackRate: player.rate, MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0]
        if let artwork = artwork { info[MPMediaItemPropertyArtwork] = artwork }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
    private func start(_ newIndex: Int, position: Double = 0) throws {
        guard tracks.indices.contains(newIndex), let raw = tracks[newIndex]["url"] as? String, let url = URL(string: raw), ["https", "file"].contains(url.scheme ?? "") else { throw NSError(domain: "Pole", code: 1, userInfo: [NSLocalizedDescriptionKey: "Некорректный адрес аудио"]) }
        try AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)
        try AVAudioSession.sharedInstance().setActive(true)
        index = newIndex; lastError = nil; artwork = nil
        let item = AVPlayerItem(url: url)
        statusObserver = item.observe(\.status, options: [.new]) { [weak self] item, _ in
            if item.status == .failed { DispatchQueue.main.async { self?.lastError = item.error?.localizedDescription ?? "Не удалось прочитать аудио"; self?.emit() } }
        }
        player.replaceCurrentItem(with: item)
        if position > 0 { player.seek(to: CMTime(seconds: position, preferredTimescale: 600)) }
        player.play(); emit()
        if let value = tracks[index]["artwork"] as? String, let artURL = URL(string: value), artURL.scheme == "https" {
            let expectedIndex = index
            URLSession.shared.dataTask(with: artURL) { [weak self] data, _, _ in
                guard let data = data, data.count < 5_000_000, let image = UIImage(data: data) else { return }
                DispatchQueue.main.async { guard let self = self, self.index == expectedIndex else { return }; self.artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }; self.updateNowPlaying() }
            }.resume()
        }
    }
    private func advance() {
        if index + 1 < tracks.count { do { try start(index + 1) } catch { lastError = error.localizedDescription; emit() } }
        else if repeatMode == "all" { do { try start(0) } catch { lastError = error.localizedDescription; emit() } }
        else { player.pause(); player.seek(to: .zero); emit() }
    }
    private func goBack() {
        if player.currentTime().seconds > 3 || index == 0 { player.seek(to: .zero) }
        else { do { try start(index - 1) } catch { lastError = error.localizedDescription; emit() } }
    }
    private func action(_ call: CAPPluginCall, _ block: @escaping () throws -> Void) {
        DispatchQueue.main.async { do { try block(); call.resolve(); self.emit() } catch { call.reject(error.localizedDescription) } }
    }
    @objc func setQueue(_ call: CAPPluginCall) { action(call) {
        guard let tracks = call.getArray("tracks", [String: Any].self), !tracks.isEmpty else { throw NSError(domain: "Pole", code: 2, userInfo: [NSLocalizedDescriptionKey: "Очередь пуста"]) }
        self.tracks = tracks; self.repeatMode = call.getString("repeat") ?? "off"
        try self.start(call.getInt("index") ?? 0, position: call.getDouble("position") ?? 0)
    } }
    @objc func play(_ call: CAPPluginCall) { action(call) { try AVAudioSession.sharedInstance().setActive(true); self.player.play() } }
    @objc func pause(_ call: CAPPluginCall) { action(call) { self.player.pause() } }
    @objc func stop(_ call: CAPPluginCall) { action(call) { self.player.pause(); self.player.replaceCurrentItem(with: nil); self.tracks = []; self.index = 0; self.lastError = nil; MPNowPlayingInfoCenter.default().nowPlayingInfo = nil } }
    @objc func seek(_ call: CAPPluginCall) { action(call) { self.player.seek(to: CMTime(seconds: max(0, call.getDouble("position") ?? 0), preferredTimescale: 600)) } }
    @objc func next(_ call: CAPPluginCall) { action(call) { self.advance() } }
    @objc func previous(_ call: CAPPluginCall) { action(call) { self.goBack() } }
    @objc func setVolume(_ call: CAPPluginCall) { action(call) { self.player.volume = Float(max(0, min(1, call.getDouble("volume") ?? 1))) } }
    @objc func setRepeat(_ call: CAPPluginCall) { action(call) { self.repeatMode = call.getString("repeat") ?? "off" } }
    @objc func setSleep(_ call: CAPPluginCall) { action(call) { let seconds = call.getDouble("seconds") ?? 0; self.sleepDate = seconds > 0 ? Date().addingTimeInterval(seconds) : nil } }
    @objc func getState(_ call: CAPPluginCall) { DispatchQueue.main.async { call.resolve(self.state()) } }
    deinit {
        if let timer = timer { player.removeTimeObserver(timer) }
        for item in notifications { NotificationCenter.default.removeObserver(item) }
        for (command, target) in remoteTargets { command.removeTarget(target) }
    }
}
